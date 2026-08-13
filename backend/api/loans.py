"""Loans & EMI amortisation."""

from __future__ import annotations

import calendar
import uuid
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, field_validator

from server import db, get_current_user
from phase2 import (
    _get_company_or_404,
    _now,
    _round2,
    _validate_date,
    ensure_category,
)

router = APIRouter(prefix="/api")

LOAN_TYPES = ["Taken", "Given"]
INTEREST_METHODS = ["Flat", "Reducing"]
LOAN_STATUSES = ["Active", "Closed"]
INSTALLMENT_STATUSES = ["Pending", "Paid"]


class LoanBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    loan_type: str
    party_name: str
    principal: float
    interest_rate_pct: float
    tenure_months: int
    start_date: str
    interest_method: str = "Reducing"
    status: str = "Active"
    notes: Optional[str] = None

    @field_validator("loan_type")
    @classmethod
    def _v_type(cls, v):
        if v not in LOAN_TYPES:
            raise ValueError(f"Loan type must be one of {LOAN_TYPES}.")
        return v

    @field_validator("party_name")
    @classmethod
    def _v_party(cls, v):
        if not v:
            raise ValueError("Party name required.")
        return v[:120]

    @field_validator("principal")
    @classmethod
    def _v_p(cls, v):
        v = float(v)
        if v <= 0:
            raise ValueError("Principal must be positive.")
        return _round2(v)

    @field_validator("interest_rate_pct")
    @classmethod
    def _v_rate(cls, v):
        v = float(v)
        if v < 0:
            raise ValueError("Interest rate cannot be negative.")
        return round(float(v), 4)

    @field_validator("tenure_months")
    @classmethod
    def _v_tenure(cls, v):
        v = int(v)
        if v <= 0 or v > 600:
            raise ValueError("Tenure must be between 1 and 600 months.")
        return v

    @field_validator("start_date")
    @classmethod
    def _v_start(cls, v):
        return _validate_date(v)

    @field_validator("interest_method")
    @classmethod
    def _v_method(cls, v):
        if v not in INTEREST_METHODS:
            raise ValueError(f"Interest method must be one of {INTEREST_METHODS}.")
        return v

    @field_validator("status")
    @classmethod
    def _v_status(cls, v):
        if v not in LOAN_STATUSES:
            raise ValueError(f"Status must be one of {LOAN_STATUSES}.")
        return v


class LoanUpdate(BaseModel):
    # V4 F-26: forbid extra fields. Previously the client could send
    # ``principal``, ``interest_rate_pct`` or ``tenure_months`` in the body
    # and receive 200 while the values were silently dropped. Loan schedule
    # math is derived from those inputs — silent-ignore is a data-integrity
    # foot-gun. Now unknown fields → 422 so callers must delete + recreate
    # a loan if they need to change principal/rate/tenure (installments
    # may already be Paid, so re-computing them mid-flight is unsafe).
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    party_name: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class Loan(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    loan_type: str
    party_name: str
    principal: float
    interest_rate_pct: float
    tenure_months: int
    start_date: str
    interest_method: str
    status: str
    emi_amount: float
    total_interest: float
    total_payable: float
    notes: Optional[str] = None
    created_at: str
    updated_at: str


class LoanInstallment(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    loan_id: str
    installment_number: int
    due_date: str
    emi_amount: float
    principal_amount: float
    interest_amount: float
    remaining_balance: float
    status: str
    paid_date: Optional[str] = None
    expense_id: Optional[str] = None


class LoanDetail(BaseModel):
    loan: Loan
    installments: List[LoanInstallment]
    summary: Dict[str, Any]


def _emi_reducing(principal: float, annual_rate_pct: float, n: int) -> float:
    if annual_rate_pct <= 0:
        return _round2(principal / n)
    r = annual_rate_pct / 100.0 / 12.0
    factor = (1 + r) ** n
    return _round2(principal * r * factor / (factor - 1))


def _emi_flat(principal: float, annual_rate_pct: float, n: int) -> float:
    years = n / 12.0
    total_interest = principal * (annual_rate_pct / 100.0) * years
    return _round2((principal + total_interest) / n)


def _add_months(start_iso: str, months: int) -> str:
    d = date.fromisoformat(start_iso)
    total = d.year * 12 + (d.month - 1) + months
    y, m = total // 12, (total % 12) + 1
    day = min(d.day, calendar.monthrange(y, m)[1])
    return date(y, m, day).isoformat()


def _build_schedule(loan: dict) -> List[dict]:
    n = loan["tenure_months"]
    p = loan["principal"]
    rate = loan["interest_rate_pct"]
    method = loan["interest_method"]
    emi = loan["emi_amount"]
    rows: List[dict] = []
    remaining = p
    if method == "Reducing":
        monthly_rate = rate / 100.0 / 12.0
        for i in range(1, n + 1):
            interest = _round2(remaining * monthly_rate)
            principal_part = _round2(emi - interest)
            if i == n:
                # Adjust last row to zero out balance
                principal_part = _round2(remaining)
                emi_this = _round2(principal_part + interest)
            else:
                emi_this = emi
            remaining = _round2(max(0.0, remaining - principal_part))
            rows.append(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": loan["user_id"],
                    "company_id": loan["company_id"],
                    "loan_id": loan["id"],
                    "installment_number": i,
                    "due_date": _add_months(loan["start_date"], i),
                    "emi_amount": emi_this,
                    "principal_amount": principal_part,
                    "interest_amount": interest,
                    "remaining_balance": remaining,
                    "status": "Pending",
                    "paid_date": None,
                    "expense_id": None,
                }
            )
    else:
        # Flat: equal principal + equal interest each month
        principal_part = _round2(p / n)
        total_interest = p * (rate / 100.0) * (n / 12.0)
        interest_part = _round2(total_interest / n)
        remaining = p
        for i in range(1, n + 1):
            if i == n:
                principal_part = _round2(remaining)
            remaining = _round2(max(0.0, remaining - principal_part))
            rows.append(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": loan["user_id"],
                    "company_id": loan["company_id"],
                    "loan_id": loan["id"],
                    "installment_number": i,
                    "due_date": _add_months(loan["start_date"], i),
                    "emi_amount": _round2(principal_part + interest_part),
                    "principal_amount": principal_part,
                    "interest_amount": interest_part,
                    "remaining_balance": remaining,
                    "status": "Pending",
                    "paid_date": None,
                    "expense_id": None,
                }
            )
    return rows


async def _sync_installment_expense(
    installment: dict, loan: dict
) -> Optional[str]:
    """Auto-link Paid installments on TAKEN loans to an Expense entry.

    Given loans (money owed to us) do NOT create expenses.
    """
    if loan["loan_type"] != "Taken":
        return None
    if installment["status"] != "Paid":
        if installment.get("expense_id"):
            await db.expenses.delete_one(
                {"id": installment["expense_id"], "user_id": installment["user_id"]}
            )
        return None
    cat = await ensure_category(
        installment["user_id"], installment["company_id"], "Loan Repayments", "expense"
    )
    title = f"EMI {installment['installment_number']}/{loan['tenure_months']} — {loan['party_name']}"
    if installment.get("expense_id"):
        await db.expenses.update_one(
            {"id": installment["expense_id"], "user_id": installment["user_id"]},
            {
                "$set": {
                    "title": title,
                    "amount": installment["emi_amount"],
                    "category_id": cat["id"],
                    "date": installment["paid_date"] or installment["due_date"],
                    "counterparty": loan["party_name"],
                    "reference": f"LOAN-{loan['id'][:8]}-{installment['installment_number']}",
                    "updated_at": _now(),
                }
            },
        )
        return installment["expense_id"]
    now = _now()
    expense_id = str(uuid.uuid4())
    await db.expenses.insert_one(
        {
            "id": expense_id,
            "user_id": installment["user_id"],
            "company_id": installment["company_id"],
            "title": title,
            "amount": installment["emi_amount"],
            "category_id": cat["id"],
            "date": installment["paid_date"] or installment["due_date"],
            "payment_method": "Bank Transfer",
            "counterparty": loan["party_name"],
            "project_id": None,
            "gst_amount": None,
            "reference": f"LOAN-{loan['id'][:8]}-{installment['installment_number']}",
            "notes": None,
            "created_at": now,
            "updated_at": now,
        }
    )
    return expense_id


# ---------- Endpoints ----------
@router.get("/companies/{company_id}/loans", response_model=List[Loan])
async def list_loans(
    company_id: str,
    loan_type: Optional[str] = None,
    status: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    q: Dict[str, Any] = {"user_id": user["id"], "company_id": company_id}
    if loan_type:
        q["loan_type"] = loan_type
    if status:
        q["status"] = status
    return (
        await db.loans.find(q, {"_id": 0}).sort("start_date", -1).to_list(1000)
    )


@router.post(
    "/companies/{company_id}/loans", response_model=Loan, status_code=201
)
async def create_loan(
    company_id: str, body: LoanBase, user: dict = Depends(get_current_user)
):
    from api.security import sanitize_text
    await _get_company_or_404(company_id, user["id"])
    party = sanitize_text(body.party_name, max_len=120)
    if not party:
        raise HTTPException(status_code=400, detail="Party name required.")
    notes_clean = sanitize_text(body.notes, max_len=500)
    now = _now()
    loan_id = str(uuid.uuid4())
    if body.interest_method == "Reducing":
        emi = _emi_reducing(body.principal, body.interest_rate_pct, body.tenure_months)
    else:
        emi = _emi_flat(body.principal, body.interest_rate_pct, body.tenure_months)
    total_payable = _round2(emi * body.tenure_months)
    total_interest = _round2(max(0.0, total_payable - body.principal))
    doc = {
        "id": loan_id,
        "user_id": user["id"],
        "company_id": company_id,
        "loan_type": body.loan_type,
        "party_name": party,
        "principal": body.principal,
        "interest_rate_pct": body.interest_rate_pct,
        "tenure_months": body.tenure_months,
        "start_date": body.start_date,
        "interest_method": body.interest_method,
        "status": body.status,
        "emi_amount": emi,
        "total_interest": total_interest,
        "total_payable": total_payable,
        "notes": notes_clean,
        "created_at": now,
        "updated_at": now,
    }
    await db.loans.insert_one(doc)
    schedule = _build_schedule(doc)
    if schedule:
        await db.loan_installments.insert_many(schedule)
    return doc


@router.put("/loans/{loan_id}", response_model=Loan)
async def update_loan(
    loan_id: str, body: LoanUpdate, user: dict = Depends(get_current_user)
):
    from api.security import sanitize_text
    existing = await db.loans.find_one(
        {"id": loan_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Loan not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    if "party_name" in raw:
        name = sanitize_text(raw["party_name"], max_len=120)
        if not name:
            raise HTTPException(status_code=400, detail="Party name required.")
        update["party_name"] = name
    if "status" in raw and raw["status"]:
        if raw["status"] not in LOAN_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid status.")
        update["status"] = raw["status"]
    if "notes" in raw:
        update["notes"] = sanitize_text(raw["notes"], max_len=500)
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = _now()
    await db.loans.update_one({"id": loan_id, "user_id": user["id"]}, {"$set": update})
    return {**existing, **update}


@router.delete("/loans/{loan_id}")
async def delete_loan(loan_id: str, user: dict = Depends(get_current_user)):
    existing = await db.loans.find_one(
        {"id": loan_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Loan not found.")
    installments = await db.loan_installments.find(
        {"loan_id": loan_id, "user_id": user["id"]}, {"_id": 0}
    ).to_list(1000)
    exp_ids = [i["expense_id"] for i in installments if i.get("expense_id")]
    if exp_ids:
        await db.expenses.delete_many(
            {"user_id": user["id"], "id": {"$in": exp_ids}}
        )
    await db.loan_installments.delete_many(
        {"loan_id": loan_id, "user_id": user["id"]}
    )
    await db.loans.delete_one({"id": loan_id, "user_id": user["id"]})
    return {"deleted": True, "id": loan_id}


@router.get("/loans/{loan_id}/detail", response_model=LoanDetail)
async def loan_detail(loan_id: str, user: dict = Depends(get_current_user)):
    loan = await db.loans.find_one(
        {"id": loan_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found.")
    installments = (
        await db.loan_installments.find(
            {"loan_id": loan_id, "user_id": user["id"]}, {"_id": 0}
        )
        .sort("installment_number", 1)
        .to_list(1000)
    )
    paid_total = _round2(
        sum(i["emi_amount"] for i in installments if i["status"] == "Paid")
    )
    remaining = _round2(max(0.0, loan["total_payable"] - paid_total))
    next_due = next(
        (i for i in installments if i["status"] == "Pending"), None
    )
    return {
        "loan": loan,
        "installments": installments,
        "summary": {
            "emi_amount": loan["emi_amount"],
            "total_payable": loan["total_payable"],
            "total_interest": loan["total_interest"],
            "paid_so_far": paid_total,
            "outstanding": remaining,
            "installments_total": len(installments),
            "installments_paid": sum(
                1 for i in installments if i["status"] == "Paid"
            ),
            "next_due_date": next_due["due_date"] if next_due else None,
            "next_due_emi": next_due["emi_amount"] if next_due else 0.0,
        },
    }


class InstallmentPayBody(BaseModel):
    paid_date: Optional[str] = None


def _validate_paid_date(paid_date: str, loan: dict) -> str:
    """Reject nonsensical paid_dates (F-22) — must be a real date, not before
    the loan start_date, and not silly-far in the future."""
    from datetime import date as _d, timedelta as _td
    try:
        pd_iso = _validate_date(paid_date)
        pd = _d.fromisoformat(pd_iso)
    except Exception:
        raise HTTPException(status_code=422, detail="Invalid paid_date.")
    try:
        start = _d.fromisoformat(loan["start_date"])
        if pd < start:
            raise HTTPException(
                status_code=422,
                detail="paid_date cannot be before the loan start date.",
            )
    except HTTPException:
        raise
    except Exception:
        pass
    if pd > _d.today() + _td(days=30):
        raise HTTPException(
            status_code=422,
            detail="paid_date cannot be more than 30 days in the future.",
        )
    return pd_iso


@router.patch(
    "/loan-installments/{installment_id}/pay",
    response_model=LoanInstallment,
)
async def pay_installment(
    installment_id: str,
    body: InstallmentPayBody = InstallmentPayBody(),
    user: dict = Depends(get_current_user),
):
    inst = await db.loan_installments.find_one(
        {"id": installment_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found.")
    loan = await db.loans.find_one(
        {"id": inst["loan_id"], "user_id": user["id"]}, {"_id": 0}
    )
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found.")
    # Default `paid_date` = today when caller doesn't supply one, so
    # pre-paying an installment that's still weeks out works. The +30d
    # future cap only applies when the client EXPLICITLY supplies a date.
    from datetime import date as _d
    if body.paid_date is None:
        paid_date = _d.today().isoformat()
        # Ensure it's still >= loan start_date.
        try:
            start = _d.fromisoformat(loan["start_date"])
            if _d.today() < start:
                paid_date = start.isoformat()
        except Exception:
            pass
    else:
        paid_date = _validate_paid_date(body.paid_date, loan)
    # Atomic conditional flip (F-03): only proceed if status is still Pending.
    # A concurrent second pay will find matched_count == 0 and be a no-op.
    result = await db.loan_installments.update_one(
        {
            "id": installment_id,
            "user_id": user["id"],
            "status": {"$ne": "Paid"},
        },
        {"$set": {"status": "Paid", "paid_date": paid_date}},
    )
    if result.matched_count == 0:
        # Already Paid — return the current doc idempotently instead of
        # double-posting a linked expense.
        return await db.loan_installments.find_one(
            {"id": installment_id, "user_id": user["id"]}, {"_id": 0}
        )
    inst.update({"status": "Paid", "paid_date": paid_date})
    inst["expense_id"] = await _sync_installment_expense(inst, loan)
    await db.loan_installments.update_one(
        {"id": installment_id, "user_id": user["id"]},
        {"$set": {"expense_id": inst["expense_id"]}},
    )
    return inst


@router.patch(
    "/loan-installments/{installment_id}/unpay",
    response_model=LoanInstallment,
)
async def unpay_installment(
    installment_id: str, user: dict = Depends(get_current_user)
):
    inst = await db.loan_installments.find_one(
        {"id": installment_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found.")
    loan = await db.loans.find_one(
        {"id": inst["loan_id"], "user_id": user["id"]}, {"_id": 0}
    )
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found.")
    # Atomic conditional flip (F-03): only if currently Paid.
    result = await db.loan_installments.update_one(
        {
            "id": installment_id,
            "user_id": user["id"],
            "status": "Paid",
        },
        {"$set": {"status": "Pending", "paid_date": None}},
    )
    if result.matched_count == 0:
        return await db.loan_installments.find_one(
            {"id": installment_id, "user_id": user["id"]}, {"_id": 0}
        )
    inst.update({"status": "Pending", "paid_date": None})
    inst["expense_id"] = await _sync_installment_expense(inst, loan)
    await db.loan_installments.update_one(
        {"id": installment_id, "user_id": user["id"]},
        {"$set": {"expense_id": inst["expense_id"]}},
    )
    return inst


@router.get("/companies/{company_id}/loans/summary")
async def loans_summary(
    company_id: str, user: dict = Depends(get_current_user)
):
    await _get_company_or_404(company_id, user["id"])
    scope = {"user_id": user["id"], "company_id": company_id, "status": "Active"}
    loans = await db.loans.find(scope, {"_id": 0}).to_list(1000)
    taken_out = 0.0
    given_out = 0.0
    next_due: Optional[dict] = None
    for loan in loans:
        inst_paid = await db.loan_installments.aggregate(
            [
                {"$match": {"loan_id": loan["id"], "status": "Paid"}},
                {"$group": {"_id": None, "s": {"$sum": "$emi_amount"}}},
            ]
        ).to_list(1)
        paid = _round2(inst_paid[0]["s"]) if inst_paid else 0.0
        outstanding = _round2(max(0.0, loan["total_payable"] - paid))
        if loan["loan_type"] == "Taken":
            taken_out += outstanding
        else:
            given_out += outstanding
        upcoming = await db.loan_installments.find_one(
            {
                "loan_id": loan["id"],
                "user_id": user["id"],
                "status": "Pending",
            },
            {"_id": 0},
            sort=[("due_date", 1)],
        )
        if upcoming:
            if next_due is None or upcoming["due_date"] < next_due["due_date"]:
                next_due = {**upcoming, "party_name": loan["party_name"], "loan_type": loan["loan_type"]}
    return {
        "taken_outstanding": _round2(taken_out),
        "given_outstanding": _round2(given_out),
        "active_loans": len(loans),
        "next_due": next_due,
    }
