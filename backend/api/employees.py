"""Employees & Salary payroll."""

from __future__ import annotations

import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from server import db, get_current_user
from phase2 import (
    PAYMENT_METHODS,
    _get_company_or_404,
    _now,
    _round2,
    _validate_date,
    ensure_category,
)

router = APIRouter(prefix="/api")

EMP_STATUSES = ["Active", "Inactive"]
SALARY_STATUSES = ["Paid", "Pending"]


# ---------- Employees ----------
class EmployeeBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str
    designation: str
    department: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    join_date: str
    monthly_salary: float
    status: str = "Active"
    bank_account: Optional[str] = None
    ifsc: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _v_name(cls, v):
        if not v:
            raise ValueError("Employee name required.")
        return v[:120]

    @field_validator("designation")
    @classmethod
    def _v_role(cls, v):
        if not v:
            raise ValueError("Designation required.")
        return v[:80]

    @field_validator("monthly_salary")
    @classmethod
    def _v_sal(cls, v):
        v = float(v)
        if v < 0:
            raise ValueError("Salary cannot be negative.")
        return _round2(v)

    @field_validator("status")
    @classmethod
    def _v_status(cls, v):
        if v not in EMP_STATUSES:
            raise ValueError(f"Status must be one of {EMP_STATUSES}.")
        return v

    @field_validator("join_date")
    @classmethod
    def _v_join(cls, v):
        return _validate_date(v)


class EmployeeUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: Optional[str] = None
    designation: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    join_date: Optional[str] = None
    monthly_salary: Optional[float] = None
    status: Optional[str] = None
    bank_account: Optional[str] = None
    ifsc: Optional[str] = None
    notes: Optional[str] = None


class Employee(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    name: str
    designation: str
    department: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    join_date: str
    monthly_salary: float
    status: str
    bank_account: Optional[str] = None
    ifsc: Optional[str] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str


class SalaryPaymentBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    year: int
    month: int
    base_amount: float
    bonus: float = 0.0
    deductions: float = 0.0
    payment_date: str
    payment_method: str = "Bank Transfer"
    status: str = "Paid"
    notes: Optional[str] = None

    @field_validator("month")
    @classmethod
    def _v_month(cls, v):
        v = int(v)
        if v < 1 or v > 12:
            raise ValueError("Month must be 1-12.")
        return v

    @field_validator("year")
    @classmethod
    def _v_year(cls, v):
        v = int(v)
        if v < 2000 or v > 2100:
            raise ValueError("Invalid year.")
        return v

    @field_validator("base_amount")
    @classmethod
    def _v_base(cls, v):
        v = float(v)
        if v < 0:
            raise ValueError("Base amount must be non-negative.")
        return _round2(v)

    @field_validator("bonus", "deductions")
    @classmethod
    def _v_extras(cls, v):
        v = float(v or 0)
        if v < 0:
            raise ValueError("Amount cannot be negative.")
        return _round2(v)

    @field_validator("payment_date")
    @classmethod
    def _v_pd(cls, v):
        return _validate_date(v)

    @field_validator("payment_method")
    @classmethod
    def _v_pm(cls, v):
        if v not in PAYMENT_METHODS:
            raise ValueError(f"Payment method must be one of {PAYMENT_METHODS}.")
        return v

    @model_validator(mode="after")
    def _check_deductions(self):
        # F-21: deductions cannot exceed gross salary (base + bonus).
        gross = float(self.base_amount or 0) + float(self.bonus or 0)
        if float(self.deductions or 0) > gross + 0.001:
            raise ValueError(
                "Deductions cannot exceed base amount + bonus."
            )
        return self

    @field_validator("status")
    @classmethod
    def _v_status(cls, v):
        if v not in SALARY_STATUSES:
            raise ValueError(f"Status must be one of {SALARY_STATUSES}.")
        return v


class SalaryPaymentUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    base_amount: Optional[float] = None
    bonus: Optional[float] = None
    deductions: Optional[float] = None
    payment_date: Optional[str] = None
    payment_method: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class SalaryPayment(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    employee_id: str
    employee_name: Optional[str] = None
    year: int
    month: int
    base_amount: float
    bonus: float
    deductions: float
    net_amount: float
    payment_date: str
    payment_method: str
    status: str
    expense_id: Optional[str] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str


def _net(base: float, bonus: float, deductions: float) -> float:
    return _round2(max(0.0, base + bonus - deductions))


async def _sync_salary_expense(payment: dict, employee_name: str) -> Optional[str]:
    """Ensure an Expense row exists for a Paid salary payment, or remove
    the linked expense if reverted to Pending. Returns the expense_id or None.
    """
    if payment["status"] != "Paid":
        # Remove any linked expense
        if payment.get("expense_id"):
            await db.expenses.delete_one(
                {"id": payment["expense_id"], "user_id": payment["user_id"]}
            )
        return None
    cat = await ensure_category(
        payment["user_id"], payment["company_id"], "Salaries", "expense"
    )
    title = f"Salary — {employee_name} · {payment['year']:04d}-{payment['month']:02d}"
    if payment.get("expense_id"):
        await db.expenses.update_one(
            {"id": payment["expense_id"], "user_id": payment["user_id"]},
            {
                "$set": {
                    "title": title,
                    "amount": payment["net_amount"],
                    "category_id": cat["id"],
                    "date": payment["payment_date"],
                    "payment_method": payment["payment_method"],
                    "counterparty": employee_name,
                    "reference": f"SAL-{payment['id'][:8]}",
                    "notes": payment.get("notes") or None,
                    "updated_at": _now(),
                }
            },
        )
        return payment["expense_id"]
    now = _now()
    expense_id = str(uuid.uuid4())
    await db.expenses.insert_one(
        {
            "id": expense_id,
            "user_id": payment["user_id"],
            "company_id": payment["company_id"],
            "title": title,
            "amount": payment["net_amount"],
            "category_id": cat["id"],
            "date": payment["payment_date"],
            "payment_method": payment["payment_method"],
            "counterparty": employee_name,
            "project_id": None,
            "gst_amount": None,
            "reference": f"SAL-{payment['id'][:8]}",
            "notes": payment.get("notes") or None,
            "created_at": now,
            "updated_at": now,
        }
    )
    return expense_id


# ---------- Employee endpoints ----------
@router.get("/companies/{company_id}/employees", response_model=List[Employee])
async def list_employees(
    company_id: str,
    status: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    q: Dict[str, Any] = {"user_id": user["id"], "company_id": company_id}
    if status:
        q["status"] = status
    return (
        await db.employees.find(q, {"_id": 0}).sort("name", 1).to_list(1000)
    )


@router.post(
    "/companies/{company_id}/employees", response_model=Employee, status_code=201
)
async def create_employee(
    company_id: str, body: EmployeeBase, user: dict = Depends(get_current_user)
):
    await _get_company_or_404(company_id, user["id"])
    now = _now()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": company_id,
        **body.model_dump(),
        "created_at": now,
        "updated_at": now,
    }
    doc["department"] = (doc.get("department") or "").strip() or None
    doc["phone"] = (doc.get("phone") or "").strip() or None
    doc["email"] = (doc.get("email") or "").strip() or None
    doc["bank_account"] = (doc.get("bank_account") or "").strip() or None
    doc["ifsc"] = (doc.get("ifsc") or "").strip() or None
    doc["notes"] = (doc.get("notes") or "").strip() or None
    await db.employees.insert_one(doc)
    return doc


@router.put("/employees/{employee_id}", response_model=Employee)
async def update_employee(
    employee_id: str,
    body: EmployeeUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.employees.find_one(
        {"id": employee_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Employee not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    for k, v in raw.items():
        if k == "monthly_salary" and v is not None:
            v = float(v)
            if v < 0:
                raise HTTPException(status_code=400, detail="Salary cannot be negative.")
            update[k] = _round2(v)
        elif k == "join_date" and v:
            update[k] = _validate_date(v)
        elif k == "status" and v:
            if v not in EMP_STATUSES:
                raise HTTPException(status_code=400, detail="Invalid status.")
            update[k] = v
        elif k in ("name", "designation"):
            val = (v or "").strip() if v is not None else None
            if val is not None and not val:
                raise HTTPException(status_code=400, detail=f"{k} required.")
            if val is not None:
                update[k] = val
        elif v is None:
            update[k] = None
        else:
            update[k] = (str(v).strip() or None) if isinstance(v, str) else v
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = _now()
    await db.employees.update_one(
        {"id": employee_id, "user_id": user["id"]}, {"$set": update}
    )
    return {**existing, **update}


@router.delete("/employees/{employee_id}")
async def delete_employee(
    employee_id: str, user: dict = Depends(get_current_user)
):
    existing = await db.employees.find_one(
        {"id": employee_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Employee not found.")
    # Delete all salary payments + their linked expenses
    payments = await db.salary_payments.find(
        {"employee_id": employee_id, "user_id": user["id"]}, {"_id": 0}
    ).to_list(1000)
    exp_ids = [p["expense_id"] for p in payments if p.get("expense_id")]
    if exp_ids:
        await db.expenses.delete_many(
            {"user_id": user["id"], "id": {"$in": exp_ids}}
        )
    await db.salary_payments.delete_many(
        {"employee_id": employee_id, "user_id": user["id"]}
    )
    await db.employees.delete_one({"id": employee_id, "user_id": user["id"]})
    return {"deleted": True, "id": employee_id}


# ---------- Salary Payments ----------
@router.get(
    "/employees/{employee_id}/salary-payments",
    response_model=List[SalaryPayment],
)
async def list_salary_payments(
    employee_id: str, user: dict = Depends(get_current_user)
):
    emp = await db.employees.find_one(
        {"id": employee_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")
    docs = (
        await db.salary_payments.find(
            {"employee_id": employee_id, "user_id": user["id"]}, {"_id": 0}
        )
        .sort([("year", -1), ("month", -1)])
        .to_list(1000)
    )
    for d in docs:
        d["employee_name"] = emp["name"]
    return docs


@router.post(
    "/employees/{employee_id}/salary-payments",
    response_model=SalaryPayment,
    status_code=201,
)
async def create_salary_payment(
    employee_id: str,
    body: SalaryPaymentBase,
    user: dict = Depends(get_current_user),
):
    emp = await db.employees.find_one(
        {"id": employee_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")
    dup = await db.salary_payments.find_one(
        {
            "user_id": user["id"],
            "company_id": emp["company_id"],
            "employee_id": employee_id,
            "year": body.year,
            "month": body.month,
        }
    )
    if dup:
        raise HTTPException(
            status_code=409,
            detail="Salary payment already exists for this employee/month.",
        )
    net = _net(body.base_amount, body.bonus, body.deductions)
    now = _now()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": emp["company_id"],
        "employee_id": employee_id,
        "year": body.year,
        "month": body.month,
        "base_amount": body.base_amount,
        "bonus": body.bonus,
        "deductions": body.deductions,
        "net_amount": net,
        "payment_date": body.payment_date,
        "payment_method": body.payment_method,
        "status": body.status,
        "notes": (body.notes or "").strip() or None,
        "expense_id": None,
        "created_at": now,
        "updated_at": now,
    }
    doc["expense_id"] = await _sync_salary_expense(doc, emp["name"])
    await db.salary_payments.insert_one(doc)
    doc["employee_name"] = emp["name"]
    return doc


@router.put(
    "/salary-payments/{payment_id}", response_model=SalaryPayment
)
async def update_salary_payment(
    payment_id: str,
    body: SalaryPaymentUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.salary_payments.find_one(
        {"id": payment_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Salary payment not found.")
    emp = await db.employees.find_one(
        {"id": existing["employee_id"], "user_id": user["id"]}, {"_id": 0}
    )
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")
    raw = body.model_dump(exclude_unset=True)
    merged: Dict[str, Any] = {**existing}
    for k, v in raw.items():
        if k in ("base_amount", "bonus", "deductions") and v is not None:
            v = float(v)
            if v < 0:
                raise HTTPException(status_code=400, detail=f"{k} cannot be negative.")
            merged[k] = _round2(v)
        elif k == "payment_date" and v:
            merged[k] = _validate_date(v)
        elif k == "payment_method" and v:
            if v not in PAYMENT_METHODS:
                raise HTTPException(status_code=400, detail="Invalid payment method.")
            merged[k] = v
        elif k == "status" and v:
            if v not in SALARY_STATUSES:
                raise HTTPException(status_code=400, detail="Invalid status.")
            merged[k] = v
        elif k == "notes":
            merged[k] = (v or "").strip() or None
    merged["net_amount"] = _net(
        merged["base_amount"], merged["bonus"], merged["deductions"]
    )
    # F-21: reject if deductions exceed gross.
    gross = float(merged["base_amount"] or 0) + float(merged["bonus"] or 0)
    if float(merged["deductions"] or 0) > gross + 0.001:
        raise HTTPException(
            status_code=422,
            detail="Deductions cannot exceed base amount + bonus.",
        )
    merged["updated_at"] = _now()
    merged["expense_id"] = await _sync_salary_expense(merged, emp["name"])
    await db.salary_payments.update_one(
        {"id": payment_id, "user_id": user["id"]}, {"$set": merged}
    )
    merged["employee_name"] = emp["name"]
    return merged


@router.delete("/salary-payments/{payment_id}")
async def delete_salary_payment(
    payment_id: str, user: dict = Depends(get_current_user)
):
    existing = await db.salary_payments.find_one(
        {"id": payment_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Salary payment not found.")
    if existing.get("expense_id"):
        await db.expenses.delete_one(
            {"id": existing["expense_id"], "user_id": user["id"]}
        )
    await db.salary_payments.delete_one(
        {"id": payment_id, "user_id": user["id"]}
    )
    return {"deleted": True, "id": payment_id}


# ---------- Payroll grid ----------
@router.get("/companies/{company_id}/payroll/{year}/{month}")
async def payroll_grid(
    company_id: str,
    year: int,
    month: int,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    if month < 1 or month > 12 or year < 2000 or year > 2100:
        raise HTTPException(status_code=422, detail="Invalid year/month.")
    employees = await db.employees.find(
        {"user_id": user["id"], "company_id": company_id, "status": "Active"},
        {"_id": 0},
    ).sort("name", 1).to_list(1000)
    payments = await db.salary_payments.find(
        {
            "user_id": user["id"],
            "company_id": company_id,
            "year": year,
            "month": month,
        },
        {"_id": 0},
    ).to_list(1000)
    payment_by_emp = {p["employee_id"]: p for p in payments}
    rows = []
    total_expected = 0.0
    total_paid = 0.0
    total_pending = 0.0
    for e in employees:
        p = payment_by_emp.get(e["id"])
        expected = float(e["monthly_salary"])
        total_expected += expected
        rows.append(
            {
                "employee_id": e["id"],
                "name": e["name"],
                "designation": e["designation"],
                "monthly_salary": expected,
                "payment": p,
            }
        )
        if p:
            if p["status"] == "Paid":
                total_paid += p["net_amount"]
            else:
                total_pending += p["net_amount"]
    return {
        "year": year,
        "month": month,
        "rows": rows,
        "totals": {
            "expected": _round2(total_expected),
            "paid": _round2(total_paid),
            "pending": _round2(total_pending),
            "unrecorded": _round2(
                max(0.0, total_expected - total_paid - total_pending)
            ),
        },
    }
