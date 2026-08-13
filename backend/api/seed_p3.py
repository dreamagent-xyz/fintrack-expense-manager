"""Idempotent Phase 3 demo seed — employees, loans, assets, budgets, notes,
reminders — layered on top of Phase 2 demo data.

Called from `server._seed_demo` and safe to call every startup: it only
inserts when no employees exist yet for the demo user.
"""

from __future__ import annotations

import logging
import random
import uuid
from datetime import date, datetime, timedelta
from typing import List

from server import db
from phase2 import _now, _round2, PAYMENT_METHODS

from api.loans import _emi_reducing, _emi_flat, _build_schedule
from api.employees import _net, _sync_salary_expense
from api.loans import _sync_installment_expense
from api.assets import _book_value

logger = logging.getLogger("seed_p3")

EMPLOYEE_PRESETS = {
    "Retail": [
        ("Anika Sharma", "Store Manager", "Operations", 55000),
        ("Ravi Kumar", "Sales Executive", "Sales", 32000),
        ("Priya Nair", "Cashier", "Front Desk", 24000),
        ("Suresh Iyer", "Stock Keeper", "Warehouse", 22000),
        ("Meera Joshi", "Marketing Lead", "Marketing", 48000),
    ],
    "Construction": [
        ("Rajesh Verma", "Site Engineer", "Projects", 62000),
        ("Kavita Rao", "Accountant", "Finance", 45000),
        ("Deepak Chauhan", "Foreman", "Projects", 38000),
        ("Neha Bhat", "Purchase Officer", "Procurement", 40000),
        ("Vikram Singh", "Safety Officer", "HSE", 42000),
        ("Sunita Kapoor", "Admin", "Admin", 28000),
    ],
}

NOTE_PRESETS = [
    ("GST filing checklist", "1. Reconcile invoices\n2. Match GSTR-2B\n3. File GSTR-3B before 20th.", "amber", True),
    ("Client follow-ups", "- Aarav Enterprises: quote pending\n- Infosys AMC renewal in April\n- Local Walk-in — payment reminder", "emerald", False),
    ("Loan review", "Compare rates from HDFC vs Kotak in Q2. Reducing balance preferred for tenure > 3y.", "indigo", False),
    ("Office reorg ideas", "- Move stock room to basement\n- Add QR code inventory tags\n- Digitize warranty cards", "slate", False),
    ("Diwali sale plan", "10% flat off + free gift wrap. Push via WhatsApp broadcast.", "rose", True),
    ("Founder journal", "Q1 was tighter than expected. Cash-flow risk in Feb — plan vendor renegotiation.", "emerald", False),
]

REMINDER_PRESETS = [
    ("Pay quarterly GST", "GST", -4),
    ("Vendor payment: Bajaj Steel Traders", "Payment", -2),
    ("Salary disbursal for the month", "Salary", 0),
    ("Renew office fire NOC", "Renewal", 5),
    ("EMI due: HDFC term loan", "EMI", 12),
    ("Team monthly review", "Other", 20),
]

ASSET_PRESETS_BY_INDUSTRY = {
    "Retail": [
        ("Point of Sale terminal", "Electronics", 65000, 6, 15),
        ("Delivery van", "Vehicle", 780000, 12, 20),
        ("Shop AC (1.5 ton)", "Electronics", 42000, 8, 10),
        ("Display shelves", "Furniture", 130000, 24, 10),
        ("Andheri store premises", "Property", 6500000, 60, 0),
    ],
    "Construction": [
        ("JCB 3DX Excavator", "Machinery", 3200000, 24, 15),
        ("Toyota Innova (site)", "Vehicle", 1850000, 18, 20),
        ("Site office cabin", "Property", 480000, 12, 8),
        ("Laptop batch (Dell)", "Electronics", 420000, 3, 30),
        ("Safety gear stock", "Equipment", 95000, 2, 25),
    ],
}


async def _migrate_asset_depreciation_v2(demo_user_id: str) -> None:
    """One-time migration: reset legacy demo assets to auto-computed
    current_value semantics and recalculate stored gain/loss for Sold assets
    using depreciated book value at sale date.

    Runs every startup but is idempotent — once an asset has the schema flag
    ``depreciation_v2`` set it is skipped.
    """
    docs = await db.assets.find(
        {
            "user_id": demo_user_id,
            "$or": [
                {"depreciation_v2": {"$exists": False}},
                {"depreciation_v2": False},
            ],
        },
        {"_id": 0},
    ).to_list(1000)
    for a in docs:
        update: dict = {"depreciation_v2": True, "updated_at": _now()}
        if a.get("status") == "Sold":
            # Recompute stored gain/loss vs depreciated book value at sale date
            sale_date = a.get("sale_date")
            book_at_sale = _book_value(
                a.get("purchase_cost", 0),
                a.get("purchase_date"),
                a.get("depreciation_rate_pct"),
                as_of=sale_date,
            )
            update["book_value_at_sale"] = book_at_sale
            if a.get("sale_price") is not None:
                update["gain_loss"] = _round2(float(a["sale_price"]) - book_at_sale)
            update["current_value"] = 0.0
        else:
            # In Use / Disposed → clear stored current_value so it auto-computes.
            update["current_value"] = None
        await db.assets.update_one(
            {"id": a["id"], "user_id": demo_user_id}, {"$set": update}
        )


async def seed_demo_phase3_data(demo_user_id: str) -> None:
    """Idempotent Phase 3 demo seed for both demo companies."""
    # Migrate existing seeded assets (safe no-op after first run)
    await _migrate_asset_depreciation_v2(demo_user_id)
    if await db.employees.count_documents({"user_id": demo_user_id}) > 0:
        return
    companies = await db.companies.find(
        {"user_id": demo_user_id}, {"_id": 0}
    ).to_list(1000)
    if not companies:
        return

    rng = random.Random(2026)
    today = date.today()
    now = _now()

    for company in companies:
        cid = company["id"]
        industry = company["industry"]
        preset = EMPLOYEE_PRESETS.get(industry, EMPLOYEE_PRESETS["Retail"])

        # --- Employees ---
        employees: List[dict] = []
        for i, (name, role, dept, sal) in enumerate(preset):
            join = today - timedelta(days=rng.randint(120, 900))
            emp = {
                "id": str(uuid.uuid4()),
                "user_id": demo_user_id,
                "company_id": cid,
                "name": name,
                "designation": role,
                "department": dept,
                "phone": f"+91 9{rng.randint(1_000_000_00, 9_999_999_99)}",
                "email": name.lower().replace(" ", ".") + "@fintrack.demo",
                "join_date": join.isoformat(),
                "monthly_salary": float(sal),
                "status": "Active",
                "bank_account": None,
                "ifsc": None,
                "notes": None,
                "created_at": now,
                "updated_at": now,
            }
            employees.append(emp)
        await db.employees.insert_many([dict(e) for e in employees])

        # --- Salary payments — last 5 months, mostly Paid; current month mostly Pending ---
        for months_ago in range(5, -1, -1):
            y = today.year
            m = today.month - months_ago
            while m < 1:
                m += 12
                y -= 1
            for e in employees:
                is_current = months_ago == 0
                pending_probability = 0.6 if is_current else 0.05
                status = "Pending" if rng.random() < pending_probability else "Paid"
                bonus = _round2(rng.uniform(0, 5000)) if rng.random() < 0.25 else 0.0
                deductions = _round2(rng.uniform(0, 3000)) if rng.random() < 0.15 else 0.0
                base = float(e["monthly_salary"])
                net_amount = _net(base, bonus, deductions)
                pay_day = 28 if not is_current else max(1, min(today.day, 28))
                payment_date = date(y, m, pay_day).isoformat()
                payment = {
                    "id": str(uuid.uuid4()),
                    "user_id": demo_user_id,
                    "company_id": cid,
                    "employee_id": e["id"],
                    "year": y,
                    "month": m,
                    "base_amount": base,
                    "bonus": bonus,
                    "deductions": deductions,
                    "net_amount": net_amount,
                    "payment_date": payment_date,
                    "payment_method": rng.choice(["Bank Transfer", "UPI"]),
                    "status": status,
                    "notes": None,
                    "expense_id": None,
                    "created_at": now,
                    "updated_at": now,
                }
                payment["expense_id"] = await _sync_salary_expense(payment, e["name"])
                await db.salary_payments.insert_one(payment)

        # --- Loans (1 Taken Reducing + 1 Given Flat) ---
        loans_plan = [
            ("Taken", "HDFC Bank Term Loan", 1500000, 11.5, 24, "Reducing"),
            ("Given", "Sundar Electricals — trade credit", 250000, 10.0, 12, "Flat"),
        ]
        for lt, party, principal, rate, tenure, method in loans_plan:
            start = today - timedelta(days=rng.randint(60, 240))
            emi = (
                _emi_reducing(principal, rate, tenure)
                if method == "Reducing"
                else _emi_flat(principal, rate, tenure)
            )
            total_payable = _round2(emi * tenure)
            total_interest = _round2(max(0.0, total_payable - principal))
            loan_doc = {
                "id": str(uuid.uuid4()),
                "user_id": demo_user_id,
                "company_id": cid,
                "loan_type": lt,
                "party_name": party,
                "principal": float(principal),
                "interest_rate_pct": rate,
                "tenure_months": tenure,
                "start_date": start.isoformat(),
                "interest_method": method,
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
            # Mark past installments as paid, upcoming as pending
            paid_count = 0
            for inst in schedule:
                due_date_obj = date.fromisoformat(inst["due_date"])
                if due_date_obj <= today:
                    inst["status"] = "Paid"
                    inst["paid_date"] = inst["due_date"]
                    if lt == "Taken":
                        inst["expense_id"] = await _sync_installment_expense(
                            inst, loan_doc
                        )
                    paid_count += 1
            if schedule:
                await db.loan_installments.insert_many(schedule)

        # --- Assets ---
        asset_preset = ASSET_PRESETS_BY_INDUSTRY.get(
            industry, ASSET_PRESETS_BY_INDUSTRY["Retail"]
        )
        for i, (name, kind, cost, months_ago, dep_pct) in enumerate(asset_preset):
            purchase = today - timedelta(days=months_ago * 30)
            dep_rate = float(dep_pct) if dep_pct > 0 else None
            status = "In Use"
            sale_price = None
            sale_date = None
            gain_loss = None
            book_value_at_sale = None
            # Sell the LAST asset in each list to demo the flow
            if i == len(asset_preset) - 1 and cost < 500_000:
                status = "Sold"
                sale_date_obj = today - timedelta(days=rng.randint(5, 40))
                sale_date = sale_date_obj.isoformat()
                book_at_sale = _book_value(
                    float(cost), purchase.isoformat(), dep_rate, sale_date
                )
                # Slightly bias sale price around the depreciated book value
                sale_price = _round2(book_at_sale * rng.uniform(0.9, 1.2))
                gain_loss = _round2(sale_price - book_at_sale)
                book_value_at_sale = book_at_sale
            asset_doc = {
                "id": str(uuid.uuid4()),
                "user_id": demo_user_id,
                "company_id": cid,
                "name": name,
                "asset_type": kind,
                "purchase_date": purchase.isoformat(),
                "purchase_cost": float(cost),
                # None = auto-compute (straight-line) at read time.
                "current_value": None,
                "depreciation_rate_pct": dep_rate,
                "location": company["name"],
                "doc_number": None,
                "status": status,
                "sale_price": sale_price,
                "sale_date": sale_date,
                "book_value_at_sale": book_value_at_sale,
                "gain_loss": gain_loss,
                "notes": None,
                "created_at": now,
                "updated_at": now,
            }
            await db.assets.insert_one(asset_doc)

        # --- Budgets (current month, per expense category — mostly OK, 1-2 over) ---
        expense_cats = await db.categories.find(
            {"user_id": demo_user_id, "company_id": cid, "type": "expense"},
            {"_id": 0, "id": 1, "name": 1},
        ).to_list(1000)
        for i, c in enumerate(expense_cats):
            # Tune caps so ~1 is over and ~1 is warn based on demo data
            base_cap = rng.randint(15, 40) * 1000
            if c["name"] == "Utilities":
                base_cap = 30_000  # Likely over given demo spend
            elif c["name"] == "Salaries":
                # Very high cap — never over
                base_cap = 5_00_000
            elif c["name"] == "Marketing":
                base_cap = 25_000
            budget_doc = {
                "id": str(uuid.uuid4()),
                "user_id": demo_user_id,
                "company_id": cid,
                "year": today.year,
                "month": today.month,
                "category_id": c["id"],
                "amount": float(base_cap),
                "created_at": now,
                "updated_at": now,
            }
            await db.budgets.insert_one(budget_doc)

    # --- Notes (user-level, not per-company) ---
    for title, body, color, pinned in NOTE_PRESETS:
        n = {
            "id": str(uuid.uuid4()),
            "user_id": demo_user_id,
            "company_id": None,
            "title": title,
            "body": body,
            "color_tag": color,
            "is_pinned": pinned,
            "created_at": now,
            "updated_at": now,
        }
        await db.notes.insert_one(n)

    # --- Reminders (mix overdue/today/upcoming) ---
    for title, rtype, days_offset in REMINDER_PRESETS:
        d = today + timedelta(days=days_offset)
        r = {
            "id": str(uuid.uuid4()),
            "user_id": demo_user_id,
            "company_id": None,
            "title": title,
            "due_at": d.isoformat() + "T09:00",
            "reminder_type": rtype,
            "linked_entity_type": None,
            "linked_entity_id": None,
            "status": "Pending",
            "notes": None,
            "created_at": now,
            "updated_at": now,
        }
        await db.reminders.insert_one(r)

    logger.info(
        "Phase 3 demo data seeded for %d companies (employees, payroll, loans, assets, budgets, notes, reminders).",
        len(companies),
    )
