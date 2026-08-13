"""Phase 4 — Reports endpoint.

Single-shot ``GET /api/reports`` that returns all 7 statement sections in a
single response so the frontend can render the report without dozens of
round-trips. Sections:

    * profit_and_loss — Income vs Expenses vs Purchases, income & expense
      breakdown by category, net profit.
    * cashflow        — Month-by-month inflow/outflow/net.
    * category        — Income & expense breakdown (same numbers as P&L but
      surfaced separately for the frontend donuts).
    * vendors         — Top vendors by purchases + outstanding payables.
    * payroll         — Salary paid per month + per-employee totals.
    * loans           — Every loan with outstanding, total interest paid,
      next due (Taken loans only for auto-post columns).
    * assets          — Total invested, current book value, sold gain/loss.

All numbers respect strict user + company isolation. When ``scope=all`` and
``company_id`` is not supplied the query fans across every company owned by
the user.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from server import db, get_current_user
from phase2 import _get_company_or_404, _round2, _validate_date
from api.assets import _book_value

router = APIRouter(prefix="/api")

VALID_PERIODS = {
    "this_month",
    "last_month",
    "this_quarter",
    "this_fy",
    "custom",
}


# ---------------------------------------------------------------------------
# Period helpers
# ---------------------------------------------------------------------------
def _fy_bounds(today: date) -> tuple[date, date]:
    """Indian financial year: Apr 1 → Mar 31.

    If today is in Jan/Feb/Mar → FY started on Apr 1 of previous calendar year.
    """
    if today.month >= 4:
        start = date(today.year, 4, 1)
        end = date(today.year + 1, 3, 31)
    else:
        start = date(today.year - 1, 4, 1)
        end = date(today.year, 3, 31)
    return start, end


def _month_bounds(y: int, m: int) -> tuple[date, date]:
    start = date(y, m, 1)
    if m == 12:
        end = date(y, 12, 31)
    else:
        end = date(y, m + 1, 1) - timedelta(days=1)
    return start, end


def _resolve_period(
    period: str,
    start_date: Optional[str],
    end_date: Optional[str],
) -> tuple[str, str, str]:
    today = date.today()
    if period == "this_month":
        s, e = _month_bounds(today.year, today.month)
        label = today.strftime("%B %Y")
    elif period == "last_month":
        y = today.year
        m = today.month - 1
        if m < 1:
            m = 12
            y -= 1
        s, e = _month_bounds(y, m)
        label = s.strftime("%B %Y")
    elif period == "this_quarter":
        # Calendar quarter (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec)
        q = (today.month - 1) // 3
        start_m = q * 3 + 1
        s = date(today.year, start_m, 1)
        e = _month_bounds(today.year, start_m + 2)[1]
        label = f"Q{q + 1} {today.year}"
    elif period == "this_fy":
        s, e = _fy_bounds(today)
        label = f"FY {s.year}–{str(e.year)[-2:]}"
    elif period == "custom":
        if not start_date or not end_date:
            raise HTTPException(
                status_code=422,
                detail="start_date and end_date are required for custom period.",
            )
        try:
            s = date.fromisoformat(start_date)
            e = date.fromisoformat(end_date)
        except (ValueError, TypeError):
            raise HTTPException(
                status_code=422,
                detail="Invalid start_date/end_date. Use YYYY-MM-DD.",
            )
        if e < s:
            raise HTTPException(
                status_code=422, detail="end_date cannot be before start_date."
            )
        label = f"{s.isoformat()} → {e.isoformat()}"
    else:
        raise HTTPException(
            status_code=422,
            detail=f"period must be one of {sorted(VALID_PERIODS)}.",
        )
    return s.isoformat(), e.isoformat(), label


def _month_series(start: date, end: date) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    y, m = start.year, start.month
    while (y, m) <= (end.year, end.month):
        first = date(y, m, 1)
        last = _month_bounds(y, m)[1]
        out.append(
            {
                "key": f"{y}-{m:02d}",
                "label": first.strftime("%b %y"),
                "start": first.isoformat(),
                "end": last.isoformat(),
                "year": y,
                "month": m,
            }
        )
        m += 1
        if m > 12:
            m = 1
            y += 1
    return out


# ---------------------------------------------------------------------------
# Aggregation helpers
# ---------------------------------------------------------------------------
async def _agg_by_category(
    collection: str,
    scope: Dict[str, Any],
    start_iso: str,
    end_iso: str,
) -> List[Dict[str, Any]]:
    match = {
        **scope,
        "date": {"$gte": start_iso, "$lte": end_iso},
    }
    pipeline = [
        {"$match": match},
        {
            "$group": {
                "_id": "$category_id",
                "total": {"$sum": "$amount"},
                "count": {"$sum": 1},
            }
        },
        {"$sort": {"total": -1}},
    ]
    rows = await db[collection].aggregate(pipeline).to_list(1000)
    # Look up names once
    cat_ids = [r["_id"] for r in rows if r["_id"]]
    cats = {
        c["id"]: c["name"]
        async for c in db.categories.find(
            {"id": {"$in": cat_ids}, "user_id": scope["user_id"]},
            {"_id": 0, "id": 1, "name": 1},
        )
    }
    out: List[Dict[str, Any]] = []
    for r in rows:
        out.append(
            {
                "category_id": r["_id"],
                "name": cats.get(r["_id"], "Uncategorized"),
                "total": _round2(r["total"] or 0),
                "count": int(r["count"] or 0),
            }
        )
    return out


async def _agg_month_sum(
    collection: str,
    scope: Dict[str, Any],
    start_iso: str,
    end_iso: str,
    amount_field: str = "amount",
) -> Dict[str, float]:
    pipeline = [
        {
            "$match": {
                **scope,
                "date": {"$gte": start_iso, "$lte": end_iso},
            }
        },
        {
            "$group": {
                "_id": {
                    "y": {"$year": {"$dateFromString": {"dateString": "$date"}}},
                    "m": {"$month": {"$dateFromString": {"dateString": "$date"}}},
                },
                "total": {"$sum": f"${amount_field}"},
            }
        },
    ]
    out: Dict[str, float] = {}
    async for r in db[collection].aggregate(pipeline):
        key = f"{r['_id']['y']}-{r['_id']['m']:02d}"
        out[key] = _round2(r["total"] or 0)
    return out


async def _company_ids(user_id: str, company_id: Optional[str]) -> List[str]:
    if company_id:
        await _get_company_or_404(company_id, user_id)
        return [company_id]
    docs = await db.companies.find(
        {"user_id": user_id}, {"_id": 0, "id": 1}
    ).to_list(1000)
    return [d["id"] for d in docs]


# ---------------------------------------------------------------------------
# Section builders
# ---------------------------------------------------------------------------
async def _build_pl(
    user_id: str,
    cids: List[str],
    start_iso: str,
    end_iso: str,
) -> Dict[str, Any]:
    scope = {"user_id": user_id, "company_id": {"$in": cids}}

    income_by_cat = await _agg_by_category("incomes", scope, start_iso, end_iso)
    expense_by_cat = await _agg_by_category("expenses", scope, start_iso, end_iso)

    # Purchases don't have a category — bucket as a single line item.
    purchase_pipeline = [
        {
            "$match": {
                **scope,
                "date": {"$gte": start_iso, "$lte": end_iso},
            }
        },
        {"$group": {"_id": None, "total": {"$sum": "$total"}, "count": {"$sum": 1}}},
    ]
    p_agg = await db.purchases.aggregate(purchase_pipeline).to_list(1)
    purchases_total = _round2(p_agg[0]["total"]) if p_agg else 0.0
    purchases_count = int(p_agg[0]["count"]) if p_agg else 0

    total_income = _round2(sum(r["total"] for r in income_by_cat))
    total_operating_expenses = _round2(sum(r["total"] for r in expense_by_cat))
    total_expenses_incl_purchases = _round2(total_operating_expenses + purchases_total)
    net_profit = _round2(total_income - total_operating_expenses - purchases_total)

    return {
        "start_date": start_iso,
        "end_date": end_iso,
        "income_by_category": income_by_cat,
        "expense_by_category": expense_by_cat,
        "purchases_total": purchases_total,
        "purchases_count": purchases_count,
        "total_income": total_income,
        # Operating expenses only (matches expense_by_category sum).
        "total_operating_expenses": total_operating_expenses,
        # Total charge against income (dashboard `expense` matches this).
        "total_expenses_incl_purchases": total_expenses_incl_purchases,
        "net_profit": net_profit,
    }


async def _build_cashflow(
    user_id: str,
    cids: List[str],
    start_iso: str,
    end_iso: str,
) -> Dict[str, Any]:
    scope = {"user_id": user_id, "company_id": {"$in": cids}}
    start = date.fromisoformat(start_iso)
    end = date.fromisoformat(end_iso)
    months = _month_series(start, end)

    inc = await _agg_month_sum("incomes", scope, start_iso, end_iso)
    exp = await _agg_month_sum("expenses", scope, start_iso, end_iso)
    pur = await _agg_month_sum("purchases", scope, start_iso, end_iso, amount_field="total")

    rows: List[Dict[str, Any]] = []
    tot_in = 0.0
    tot_out = 0.0
    for mo in months:
        i = inc.get(mo["key"], 0.0)
        e = exp.get(mo["key"], 0.0) + pur.get(mo["key"], 0.0)
        rows.append(
            {
                "label": mo["label"],
                "key": mo["key"],
                "inflow": _round2(i),
                "outflow": _round2(e),
                "net": _round2(i - e),
            }
        )
        tot_in += i
        tot_out += e
    return {
        "months": rows,
        "total_inflow": _round2(tot_in),
        "total_outflow": _round2(tot_out),
        "total_net": _round2(tot_in - tot_out),
    }


async def _build_vendors(
    user_id: str,
    cids: List[str],
    start_iso: str,
    end_iso: str,
) -> Dict[str, Any]:
    scope = {"user_id": user_id, "company_id": {"$in": cids}}
    match = {
        **scope,
        "date": {"$gte": start_iso, "$lte": end_iso},
    }
    pipeline = [
        {"$match": match},
        {
            "$group": {
                "_id": "$vendor_id",
                "total_purchases": {"$sum": "$total"},
                "outstanding": {
                    "$sum": {
                        "$subtract": [
                            "$total",
                            {"$ifNull": ["$amount_paid", 0]},
                        ]
                    }
                },
                "count": {"$sum": 1},
            }
        },
        {"$sort": {"total_purchases": -1}},
    ]
    rows = await db.purchases.aggregate(pipeline).to_list(1000)
    vendor_ids = [r["_id"] for r in rows if r["_id"]]
    vendors = {
        v["id"]: v["name"]
        async for v in db.vendors.find(
            {"id": {"$in": vendor_ids}, "user_id": user_id},
            {"_id": 0, "id": 1, "name": 1},
        )
    }
    out = []
    for r in rows:
        out.append(
            {
                "vendor_id": r["_id"],
                "name": vendors.get(r["_id"], "Direct purchase"),
                "total_purchases": _round2(r["total_purchases"] or 0),
                "outstanding": _round2(max(0.0, r["outstanding"] or 0)),
                "purchase_count": int(r["count"] or 0),
            }
        )
    total_outstanding = _round2(sum(v["outstanding"] for v in out))
    return {"vendors": out, "total_outstanding": total_outstanding}


async def _build_payroll(
    user_id: str,
    cids: List[str],
    start_iso: str,
    end_iso: str,
) -> Dict[str, Any]:
    """Salary payments (all statuses) in period."""
    start = date.fromisoformat(start_iso)
    end = date.fromisoformat(end_iso)
    match = {
        "user_id": user_id,
        "company_id": {"$in": cids},
    }
    pays = await db.salary_payments.find(match, {"_id": 0}).to_list(10000)

    def _in_period(p: dict) -> bool:
        pd = p.get("payment_date")
        if not pd:
            return False
        try:
            d = date.fromisoformat(pd)
        except Exception:
            return False
        return start <= d <= end

    filtered = [p for p in pays if _in_period(p)]

    # Per-month totals for chart
    per_month: Dict[str, Dict[str, Any]] = {}
    for mo in _month_series(start, end):
        per_month[mo["key"]] = {
            "label": mo["label"],
            "key": mo["key"],
            "paid": 0.0,
            "pending": 0.0,
            "employees": set(),
        }
    for p in filtered:
        key = f"{int(p['year']):04d}-{int(p['month']):02d}"
        if key not in per_month:
            continue
        bucket = per_month[key]
        amt = float(p.get("net_amount") or 0)
        if p.get("status") == "Paid":
            bucket["paid"] += amt
        else:
            bucket["pending"] += amt
        bucket["employees"].add(p.get("employee_id"))
    month_rows = []
    for m in per_month.values():
        m["paid"] = _round2(m["paid"])
        m["pending"] = _round2(m["pending"])
        m["employee_count"] = len(m["employees"])
        del m["employees"]
        month_rows.append(m)

    # Per-employee totals
    per_emp: Dict[str, Dict[str, Any]] = {}
    for p in filtered:
        eid = p.get("employee_id")
        if not eid:
            continue
        e = per_emp.setdefault(
            eid,
            {"employee_id": eid, "paid": 0.0, "pending": 0.0, "count": 0},
        )
        e["count"] += 1
        amt = float(p.get("net_amount") or 0)
        if p.get("status") == "Paid":
            e["paid"] += amt
        else:
            e["pending"] += amt
    if per_emp:
        employees = {
            emp["id"]: emp
            async for emp in db.employees.find(
                {"id": {"$in": list(per_emp.keys())}, "user_id": user_id},
                {"_id": 0, "id": 1, "name": 1, "designation": 1},
            )
        }
        for eid, row in per_emp.items():
            emp = employees.get(eid, {})
            row["name"] = emp.get("name", "Unknown")
            row["designation"] = emp.get("designation", "")
            row["paid"] = _round2(row["paid"])
            row["pending"] = _round2(row["pending"])

    total_paid = _round2(sum(r["paid"] for r in month_rows))
    total_pending = _round2(sum(r["pending"] for r in month_rows))

    return {
        "months": sorted(month_rows, key=lambda r: r["key"]),
        "employees": sorted(
            per_emp.values(), key=lambda r: r["paid"], reverse=True
        ),
        "total_paid": total_paid,
        "total_pending": total_pending,
    }


async def _build_loans(user_id: str, cids: List[str]) -> Dict[str, Any]:
    """All loans (not filtered by period — loans are ongoing entities)."""
    loans = await db.loans.find(
        {"user_id": user_id, "company_id": {"$in": cids}}, {"_id": 0}
    ).to_list(1000)
    rows = []
    total_taken_out = 0.0
    total_given_out = 0.0
    total_interest_paid = 0.0
    today_iso = date.today().isoformat()
    for l in loans:
        installments = await db.loan_installments.find(
            {"loan_id": l["id"], "user_id": user_id}, {"_id": 0}
        ).to_list(1000)
        paid = [i for i in installments if i.get("status") == "Paid"]
        pending = [i for i in installments if i.get("status") != "Paid"]
        principal_paid = _round2(sum(float(i.get("principal_amount", 0)) for i in paid))
        interest_paid = _round2(sum(float(i.get("interest_amount", 0)) for i in paid))
        outstanding = _round2(max(0.0, float(l["principal"]) - principal_paid))
        next_due = None
        for i in sorted(pending, key=lambda x: x.get("due_date", "")):
            next_due = {
                "installment_number": i.get("installment_number"),
                "due_date": i.get("due_date"),
                "emi_amount": i.get("emi_amount"),
            }
            break
        rows.append(
            {
                "id": l["id"],
                "party_name": l.get("party_name"),
                "loan_type": l.get("loan_type"),
                "principal": _round2(float(l.get("principal", 0))),
                "interest_rate_pct": l.get("interest_rate_pct"),
                "tenure_months": l.get("tenure_months"),
                "emi_amount": l.get("emi_amount"),
                "principal_paid": principal_paid,
                "interest_paid": interest_paid,
                "outstanding": outstanding,
                "paid_count": len(paid),
                "pending_count": len(pending),
                "next_due": next_due,
                "start_date": l.get("start_date"),
                "status": l.get("status"),
            }
        )
        if l.get("loan_type") == "Taken":
            total_taken_out += outstanding
            total_interest_paid += interest_paid
        elif l.get("loan_type") == "Given":
            total_given_out += outstanding
    # Sort: overdue first
    rows.sort(
        key=lambda r: (
            0 if (r["next_due"] and r["next_due"]["due_date"] and r["next_due"]["due_date"] < today_iso) else 1,
            r["next_due"]["due_date"] if r["next_due"] else "9999-99-99",
        )
    )
    return {
        "loans": rows,
        "total_taken_outstanding": _round2(total_taken_out),
        "total_given_outstanding": _round2(total_given_out),
        "total_interest_paid": _round2(total_interest_paid),
    }


async def _build_assets(user_id: str, cids: List[str]) -> Dict[str, Any]:
    """Assets snapshot (ignores period — assets are a running register)."""
    docs = await db.assets.find(
        {"user_id": user_id, "company_id": {"$in": cids}}, {"_id": 0}
    ).to_list(1000)
    rows = []
    total_invested = 0.0
    total_book_value = 0.0
    total_sold_gain = 0.0
    counts = {"In Use": 0, "Sold": 0, "Disposed": 0}
    for a in docs:
        bv = _book_value(
            a.get("purchase_cost", 0),
            a.get("purchase_date"),
            a.get("depreciation_rate_pct"),
        )
        cv_override = a.get("current_value")
        if a.get("status") == "Sold":
            current_value = 0.0
        elif cv_override is not None:
            current_value = _round2(float(cv_override))
        else:
            current_value = bv
        rows.append(
            {
                "id": a["id"],
                "name": a.get("name"),
                "asset_type": a.get("asset_type"),
                "purchase_date": a.get("purchase_date"),
                "purchase_cost": _round2(float(a.get("purchase_cost", 0))),
                "book_value": bv,
                "current_value": current_value,
                "depreciation_rate_pct": a.get("depreciation_rate_pct"),
                "status": a.get("status"),
                "sale_price": a.get("sale_price"),
                "sale_date": a.get("sale_date"),
                "gain_loss": a.get("gain_loss"),
            }
        )
        total_invested += float(a.get("purchase_cost", 0) or 0)
        if a.get("status") == "In Use":
            total_book_value += current_value
        if a.get("status") == "Sold":
            total_sold_gain += float(a.get("gain_loss") or 0)
        counts[a.get("status", "In Use")] = counts.get(a.get("status", "In Use"), 0) + 1
    return {
        "assets": rows,
        "total_invested": _round2(total_invested),
        "total_book_value": _round2(total_book_value),
        "total_sold_gain": _round2(total_sold_gain),
        "counts": counts,
    }


# ---------------------------------------------------------------------------
# Public endpoint
# ---------------------------------------------------------------------------
@router.get("/reports")
async def generate_report(
    period: str = Query("this_month"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    scope: str = Query("company"),  # "company" | "all"
    company_id: Optional[str] = Query(None),
    year: Optional[str] = Query(None),
    month: Optional[str] = Query(None),
    user: dict = Depends(get_current_user),
):
    if scope not in ("company", "all"):
        raise HTTPException(
            status_code=422, detail="scope must be 'company' or 'all'."
        )
    if scope == "company" and not company_id:
        raise HTTPException(
            status_code=422,
            detail="company_id required when scope=company.",
        )
    # F-20: reject explicit year/month with non-numeric or out-of-range values.
    # The report endpoint uses `period` (or custom start/end); year/month are
    # not part of the input contract, but if a caller passes them we validate
    # so nonsense values don't silently succeed.
    if year is not None:
        try:
            y_int = int(year)
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="Invalid year.")
        if y_int < 2000 or y_int > 2100:
            raise HTTPException(status_code=422, detail="Invalid year.")
    if month is not None:
        try:
            m_int = int(month)
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="Invalid month.")
        if m_int < 1 or m_int > 12:
            raise HTTPException(status_code=422, detail="Invalid month.")
    start_iso, end_iso, label = _resolve_period(period, start_date, end_date)
    effective_company_id = company_id if scope == "company" else None
    cids = await _company_ids(user["id"], effective_company_id)
    if not cids:
        # No companies yet
        return {
            "meta": {
                "period": period,
                "start_date": start_iso,
                "end_date": end_iso,
                "label": label,
                "scope": scope,
                "company_id": company_id,
                "company_ids": [],
                "generated_at": datetime.now().isoformat(),
            },
            "profit_and_loss": {
                "income_by_category": [],
                "expense_by_category": [],
                "purchases_total": 0.0,
                "purchases_count": 0,
                "total_income": 0.0,
                "total_operating_expenses": 0.0,
                "total_expenses_incl_purchases": 0.0,
                "net_profit": 0.0,
                "start_date": start_iso,
                "end_date": end_iso,
            },
            "cashflow": {"months": [], "total_inflow": 0, "total_outflow": 0, "total_net": 0},
            "vendors": {"vendors": [], "total_outstanding": 0.0},
            "payroll": {"months": [], "employees": [], "total_paid": 0.0, "total_pending": 0.0},
            "loans": {"loans": [], "total_taken_outstanding": 0.0, "total_given_outstanding": 0.0, "total_interest_paid": 0.0},
            "assets": {"assets": [], "total_invested": 0.0, "total_book_value": 0.0, "total_sold_gain": 0.0, "counts": {"In Use": 0, "Sold": 0, "Disposed": 0}},
        }

    # Fetch companies for meta
    company_docs = await db.companies.find(
        {"id": {"$in": cids}, "user_id": user["id"]},
        {"_id": 0, "id": 1, "name": 1, "industry": 1, "logo_color": 1},
    ).to_list(1000)

    pl = await _build_pl(user["id"], cids, start_iso, end_iso)
    cashflow = await _build_cashflow(user["id"], cids, start_iso, end_iso)
    vendors = await _build_vendors(user["id"], cids, start_iso, end_iso)
    payroll = await _build_payroll(user["id"], cids, start_iso, end_iso)
    loans = await _build_loans(user["id"], cids)
    assets = await _build_assets(user["id"], cids)

    return {
        "meta": {
            "period": period,
            "start_date": start_iso,
            "end_date": end_iso,
            "label": label,
            "scope": scope,
            "company_id": company_id,
            "company_ids": cids,
            "companies": company_docs,
            "generated_at": datetime.now().isoformat(),
        },
        "profit_and_loss": pl,
        "cashflow": cashflow,
        "vendors": vendors,
        "payroll": payroll,
        "loans": loans,
        "assets": assets,
    }
