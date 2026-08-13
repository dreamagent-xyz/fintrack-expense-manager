"""Phase 4 — One-click "Load sample data" for empty companies.

Endpoint: ``POST /api/companies/{cid}/load-sample-data``.

Idempotency: the endpoint refuses (409) if the target company already has
any expense / income / purchase / employee / asset / loan record. This keeps
the operation safe for new companies only.

Frontend uses ``GET /api/companies/{cid}/has-data`` to decide whether to show
the button — hides it once data exists.
"""

from __future__ import annotations

import random
import uuid
from datetime import date, timedelta
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException

from server import db, get_current_user
from phase2 import _get_company_or_404, _now, _round2, PAYMENT_METHODS
from api.employees import _net, _sync_salary_expense
from api.loans import _emi_reducing, _build_schedule, _sync_installment_expense
from api.assets import _book_value

router = APIRouter(prefix="/api")


async def _company_has_data(cid: str, uid: str) -> bool:
    for coll in (
        "expenses",
        "incomes",
        "purchases",
        "employees",
        "assets",
        "loans",
        "budgets",
        "projects",
    ):
        cnt = await db[coll].count_documents(
            {"user_id": uid, "company_id": cid}, limit=1
        )
        if cnt:
            return True
    return False


async def _ensure_default_categories(cid: str, uid: str) -> Dict[str, List[Dict[str, str]]]:
    exp_defaults = [
        "Rent",
        "Utilities",
        "Salaries",
        "Marketing",
        "Office Supplies",
        "Maintenance",
        "Loan Repayments",
        "Miscellaneous",
    ]
    inc_defaults = ["Product Sales", "Services", "Consulting", "Interest", "Other Income"]
    existing = await db.categories.find(
        {"user_id": uid, "company_id": cid}, {"_id": 0, "id": 1, "name": 1, "type": 1}
    ).to_list(1000)
    seen = {(c["type"], c["name"]) for c in existing}
    now = _now()
    for name in exp_defaults:
        if ("expense", name) not in seen:
            await db.categories.insert_one(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": uid,
                    "company_id": cid,
                    "name": name,
                    "type": "expense",
                    "created_at": now,
                    "updated_at": now,
                }
            )
    for name in inc_defaults:
        if ("income", name) not in seen:
            await db.categories.insert_one(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": uid,
                    "company_id": cid,
                    "name": name,
                    "type": "income",
                    "created_at": now,
                    "updated_at": now,
                }
            )
    cats = await db.categories.find(
        {"user_id": uid, "company_id": cid}, {"_id": 0}
    ).to_list(1000)
    exp = [c for c in cats if c["type"] == "expense"]
    inc = [c for c in cats if c["type"] == "income"]
    return {"expense": exp, "income": inc}


@router.get("/companies/{company_id}/has-data")
async def has_data(company_id: str, user: dict = Depends(get_current_user)):
    await _get_company_or_404(company_id, user["id"])
    return {"has_data": await _company_has_data(company_id, user["id"])}


@router.post("/companies/{company_id}/load-sample-data")
async def load_sample_data(
    company_id: str, user: dict = Depends(get_current_user)
):
    company = await _get_company_or_404(company_id, user["id"])
    if await _company_has_data(company_id, user["id"]):
        raise HTTPException(
            status_code=409,
            detail="This company already has data. Sample data can only be loaded into an empty company.",
        )

    uid = user["id"]
    cats = await _ensure_default_categories(company_id, uid)
    exp_cats = cats["expense"]
    inc_cats = cats["income"]

    rng = random.Random(f"sample:{company_id}:{uid}")
    today = date.today()
    now = _now()

    counters: Dict[str, int] = {}

    def _bump(k: str, n: int = 1) -> None:
        counters[k] = counters.get(k, 0) + n

    # -- Vendors --
    vendors = []
    for name in ("Sundar Traders", "Metro Wholesale", "Ashoka Supplies"):
        vdoc = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "company_id": company_id,
            "name": name,
            "contact_person": None,
            "phone": None,
            "email": None,
            "address": None,
            "notes": None,
            "created_at": now,
            "updated_at": now,
        }
        await db.vendors.insert_one(vdoc)
        vendors.append(vdoc)
    _bump("vendors", len(vendors))

    # -- Expenses (25 over last 3 months) --
    exp_titles = [
        "Electricity bill",
        "Internet subscription",
        "Team lunch",
        "Marketing campaign",
        "Office supplies",
        "Rent payment",
        "Cloud hosting",
        "Water bill",
        "Courier charges",
        "Staff training",
    ]
    for _ in range(25):
        d = today - timedelta(days=rng.randint(0, 90))
        cat = rng.choice(exp_cats)
        title = rng.choice(exp_titles)
        amount = _round2(rng.randint(500, 12000))
        await db.expenses.insert_one(
            {
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "company_id": company_id,
                "title": title,
                "amount": amount,
                "date": d.isoformat(),
                "category_id": cat["id"],
                "payment_method": rng.choice(PAYMENT_METHODS),
                "counterparty": None,
                "project_id": None,
                "gst_amount": None,
                "reference": None,
                "notes": None,
                "created_at": now,
                "updated_at": now,
            }
        )
    _bump("expenses", 25)

    # -- Incomes (15 over last 3 months) --
    inc_titles = ["Product sale", "Consulting fee", "Service contract", "Retainer"]
    for _ in range(15):
        d = today - timedelta(days=rng.randint(0, 90))
        cat = rng.choice(inc_cats)
        title = rng.choice(inc_titles)
        amount = _round2(rng.randint(5000, 60000))
        await db.incomes.insert_one(
            {
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "company_id": company_id,
                "title": title,
                "amount": amount,
                "date": d.isoformat(),
                "category_id": cat["id"],
                "payment_method": rng.choice(PAYMENT_METHODS),
                "counterparty": None,
                "project_id": None,
                "gst_amount": None,
                "reference": None,
                "notes": None,
                "created_at": now,
                "updated_at": now,
            }
        )
    _bump("incomes", 15)

    # -- Purchases (8 with mixed payment status) --
    for i in range(8):
        d = today - timedelta(days=rng.randint(0, 60))
        v = rng.choice(vendors)
        qty = rng.randint(1, 20)
        unit_price = _round2(rng.randint(300, 3000))
        total = _round2(qty * unit_price)
        paid = rng.choice([total, total * 0.5, 0.0])
        status = "Paid" if paid == total else ("Partial" if paid > 0 else "Unpaid")
        await db.purchases.insert_one(
            {
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "company_id": company_id,
                "item": f"Purchase order #{i + 1:03d}",
                "vendor_id": v["id"],
                "vendor_name": v["name"],
                "quantity": qty,
                "unit_price": unit_price,
                "total": total,
                "amount_paid": _round2(paid),
                "date": d.isoformat(),
                "invoice_number": f"INV-{d.strftime('%y%m')}-{i + 1:03d}",
                "payment_status": status,
                "category_id": None,
                "project_id": None,
                "notes": None,
                "created_at": now,
                "updated_at": now,
            }
        )
    _bump("purchases", 8)

    # -- Employees + 2 months of salary payments --
    emp_presets = [
        ("Rahul Menon", "Manager", "Operations", 45000),
        ("Sneha Rao", "Executive", "Sales", 30000),
        ("Karan Malhotra", "Analyst", "Finance", 38000),
    ]
    employees = []
    for name, role, dept, sal in emp_presets:
        emp = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "company_id": company_id,
            "name": name,
            "designation": role,
            "department": dept,
            "phone": None,
            "email": None,
            "join_date": (today - timedelta(days=rng.randint(180, 800))).isoformat(),
            "monthly_salary": float(sal),
            "status": "Active",
            "bank_account": None,
            "ifsc": None,
            "notes": None,
            "created_at": now,
            "updated_at": now,
        }
        await db.employees.insert_one(emp)
        employees.append(emp)
    _bump("employees", len(employees))

    for months_ago in (1, 0):
        y = today.year
        m = today.month - months_ago
        while m < 1:
            m += 12
            y -= 1
        for e in employees:
            base = float(e["monthly_salary"])
            net_amount = _net(base, 0.0, 0.0)
            status = "Paid" if months_ago == 1 else "Pending"
            payment_date = date(y, m, min(28, today.day if months_ago == 0 else 28)).isoformat()
            payment = {
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "company_id": company_id,
                "employee_id": e["id"],
                "year": y,
                "month": m,
                "base_amount": base,
                "bonus": 0.0,
                "deductions": 0.0,
                "net_amount": net_amount,
                "payment_date": payment_date,
                "payment_method": "Bank Transfer",
                "status": status,
                "notes": None,
                "expense_id": None,
                "created_at": now,
                "updated_at": now,
            }
            payment["expense_id"] = await _sync_salary_expense(payment, e["name"])
            await db.salary_payments.insert_one(payment)
    _bump("salary_payments", 6)

    # -- One taken loan (5L / 12m / 12% reducing) with past installments paid --
    principal = 500_000
    rate = 12.0
    tenure = 12
    emi = _emi_reducing(principal, rate, tenure)
    total_payable = _round2(emi * tenure)
    total_interest = _round2(max(0.0, total_payable - principal))
    start = today - timedelta(days=90)
    loan_doc = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "company_id": company_id,
        "loan_type": "Taken",
        "party_name": "Sample Bank Working Capital",
        "principal": float(principal),
        "interest_rate_pct": rate,
        "tenure_months": tenure,
        "start_date": start.isoformat(),
        "interest_method": "Reducing",
        "status": "Active",
        "emi_amount": emi,
        "total_interest": total_interest,
        "total_payable": total_payable,
        "notes": None,
        "created_at": now,
        "updated_at": now,
    }
    await db.loans.insert_one(loan_doc)
    schedule = _build_schedule(loan_doc)
    for inst in schedule:
        due_date_obj = date.fromisoformat(inst["due_date"])
        if due_date_obj <= today:
            inst["status"] = "Paid"
            inst["paid_date"] = inst["due_date"]
            inst["expense_id"] = await _sync_installment_expense(inst, loan_doc)
    if schedule:
        await db.loan_installments.insert_many(schedule)
    _bump("loans", 1)

    # -- 3 assets --
    asset_presets = [
        ("Office laptop", "Electronics", 90000, 6, 25),
        ("Delivery bike", "Vehicle", 130000, 12, 20),
        ("Reception furniture", "Furniture", 55000, 18, 10),
    ]
    for name, kind, cost, months_ago, dep_pct in asset_presets:
        purchase = today - timedelta(days=months_ago * 30)
        await db.assets.insert_one(
            {
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "company_id": company_id,
                "name": name,
                "asset_type": kind,
                "purchase_date": purchase.isoformat(),
                "purchase_cost": float(cost),
                "current_value": None,
                "depreciation_rate_pct": float(dep_pct),
                "location": company["name"],
                "doc_number": None,
                "status": "In Use",
                "sale_price": None,
                "sale_date": None,
                "book_value_at_sale": None,
                "gain_loss": None,
                "notes": None,
                "depreciation_v2": True,
                "created_at": now,
                "updated_at": now,
            }
        )
    _bump("assets", len(asset_presets))

    # -- One project --
    proj = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "company_id": company_id,
        "name": "Q3 launch campaign",
        "client": "Internal",
        "status": "In Progress",
        "start_date": (today - timedelta(days=30)).isoformat(),
        "end_date": None,
        "budget_amount": 100000.0,
        "notes": None,
        "created_at": now,
        "updated_at": now,
    }
    await db.projects.insert_one(proj)
    _bump("projects", 1)

    # -- Current-month budgets --
    for c in exp_cats[:4]:
        await db.budgets.insert_one(
            {
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "company_id": company_id,
                "year": today.year,
                "month": today.month,
                "category_id": c["id"],
                "amount": float(rng.randint(15, 40) * 1000),
                "created_at": now,
                "updated_at": now,
            }
        )
    _bump("budgets", 4)

    return {"loaded": True, "counters": counters}
