"""Budgets — per company, per month, per category."""

from __future__ import annotations

import calendar
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator

from server import db, get_current_user
from phase2 import _get_company_or_404, _now, _round2

router = APIRouter(prefix="/api")


class BudgetSetBody(BaseModel):
    amount: float

    @field_validator("amount")
    @classmethod
    def _v(cls, v):
        v = float(v)
        if v < 0:
            raise ValueError("Amount cannot be negative.")
        return _round2(v)


def _month_bounds(y: int, m: int) -> tuple[str, str]:
    _, last = calendar.monthrange(y, m)
    return f"{y:04d}-{m:02d}-01", f"{y:04d}-{m:02d}-{last:02d}"


def _shift_month(y: int, m: int, delta: int) -> tuple[int, int]:
    total = y * 12 + (m - 1) + delta
    return total // 12, (total % 12) + 1


async def _actual_by_category(user_id: str, company_id: str, y: int, m: int):
    a, b = _month_bounds(y, m)
    pipeline = [
        {
            "$match": {
                "user_id": user_id,
                "company_id": company_id,
                "date": {"$gte": a, "$lte": b},
            }
        },
        {
            "$group": {
                "_id": "$category_id",
                "total": {"$sum": "$amount"},
                "count": {"$sum": 1},
            }
        },
    ]
    docs = await db.expenses.aggregate(pipeline).to_list(1000)
    return {d["_id"]: _round2(d["total"]) for d in docs}


def _validate_ym(year: int, month: int) -> None:
    """Reject nonsense year/month (F-15/F-20)."""
    if not isinstance(year, int) or year < 2000 or year > 2100:
        raise HTTPException(status_code=422, detail="Invalid year.")
    if not isinstance(month, int) or month < 1 or month > 12:
        raise HTTPException(status_code=422, detail="Invalid month.")


@router.get("/companies/{company_id}/budgets/{year}/{month}")
async def get_budgets(
    company_id: str,
    year: int,
    month: int,
    user: dict = Depends(get_current_user),
):
    _validate_ym(year, month)
    await _get_company_or_404(company_id, user["id"])
    categories = await db.categories.find(
        {"user_id": user["id"], "company_id": company_id, "type": "expense"},
        {"_id": 0},
    ).sort("name", 1).to_list(1000)
    actuals = await _actual_by_category(user["id"], company_id, year, month)
    budgets = await db.budgets.find(
        {
            "user_id": user["id"],
            "company_id": company_id,
            "year": year,
            "month": month,
        },
        {"_id": 0},
    ).to_list(1000)
    bud_by_cat: Dict[Optional[str], dict] = {b["category_id"]: b for b in budgets}
    rows: List[dict] = []
    for c in categories:
        b = bud_by_cat.get(c["id"])
        actual = float(actuals.get(c["id"], 0))
        cap = float(b["amount"]) if b else 0.0
        pct = (actual / cap * 100.0) if cap > 0 else None
        rows.append(
            {
                "category_id": c["id"],
                "category_name": c["name"],
                "cap": _round2(cap),
                "actual": _round2(actual),
                "pct": None if pct is None else _round2(pct),
                "state": (
                    "over"
                    if pct is not None and pct > 100
                    else "warn"
                    if pct is not None and pct >= 80
                    else "ok"
                    if cap > 0
                    else "unset"
                ),
            }
        )
    # Overall (no category)
    overall_budget = bud_by_cat.get(None)
    total_actual = _round2(sum(float(v or 0) for v in actuals.values()))
    overall = None
    if overall_budget:
        cap = float(overall_budget["amount"])
        pct = (total_actual / cap * 100.0) if cap > 0 else None
        overall = {
            "cap": _round2(cap),
            "actual": total_actual,
            "pct": None if pct is None else _round2(pct),
            "state": (
                "over"
                if pct is not None and pct > 100
                else "warn"
                if pct is not None and pct >= 80
                else "ok"
            ),
        }
    return {
        "year": year,
        "month": month,
        "rows": rows,
        "overall": overall,
        "total_actual": total_actual,
    }


@router.put(
    "/companies/{company_id}/budgets/{year}/{month}/{category_id}"
)
async def upsert_budget(
    company_id: str,
    year: int,
    month: int,
    category_id: str,
    body: BudgetSetBody,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    if month < 1 or month > 12:
        raise HTTPException(status_code=400, detail="Invalid month.")
    # Validate category ownership unless it's the sentinel "overall"
    if category_id != "overall":
        cat = await db.categories.find_one(
            {
                "id": category_id,
                "user_id": user["id"],
                "company_id": company_id,
                "type": "expense",
            }
        )
        if not cat:
            raise HTTPException(status_code=400, detail="Invalid category.")
    cat_key = None if category_id == "overall" else category_id
    now = _now()
    existing = await db.budgets.find_one(
        {
            "user_id": user["id"],
            "company_id": company_id,
            "year": year,
            "month": month,
            "category_id": cat_key,
        }
    )
    if existing:
        await db.budgets.update_one(
            {"id": existing["id"]},
            {"$set": {"amount": body.amount, "updated_at": now}},
        )
        return {"id": existing["id"], "amount": body.amount, "updated": True}
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": company_id,
        "year": year,
        "month": month,
        "category_id": cat_key,
        "amount": body.amount,
        "created_at": now,
        "updated_at": now,
    }
    await db.budgets.insert_one(doc)
    return {"id": doc["id"], "amount": body.amount, "created": True}


@router.delete(
    "/companies/{company_id}/budgets/{year}/{month}/{category_id}"
)
async def delete_budget(
    company_id: str,
    year: int,
    month: int,
    category_id: str,
    user: dict = Depends(get_current_user),
):
    _validate_ym(year, month)
    await _get_company_or_404(company_id, user["id"])
    cat_key = None if category_id == "overall" else category_id
    res = await db.budgets.delete_one(
        {
            "user_id": user["id"],
            "company_id": company_id,
            "year": year,
            "month": month,
            "category_id": cat_key,
        }
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Budget not set.")
    return {"deleted": True}


@router.post(
    "/companies/{company_id}/budgets/{year}/{month}/copy-from-last"
)
async def copy_from_last(
    company_id: str,
    year: int,
    month: int,
    user: dict = Depends(get_current_user),
):
    _validate_ym(year, month)
    await _get_company_or_404(company_id, user["id"])
    py, pm = _shift_month(year, month, -1)
    prev = await db.budgets.find(
        {
            "user_id": user["id"],
            "company_id": company_id,
            "year": py,
            "month": pm,
        },
        {"_id": 0},
    ).to_list(1000)
    if not prev:
        return {"copied": 0}
    inserted = 0
    now = _now()
    for b in prev:
        dup = await db.budgets.find_one(
            {
                "user_id": user["id"],
                "company_id": company_id,
                "year": year,
                "month": month,
                "category_id": b["category_id"],
            }
        )
        if dup:
            continue
        await db.budgets.insert_one(
            {
                "id": str(uuid.uuid4()),
                "user_id": user["id"],
                "company_id": company_id,
                "year": year,
                "month": month,
                "category_id": b["category_id"],
                "amount": b["amount"],
                "created_at": now,
                "updated_at": now,
            }
        )
        inserted += 1
    return {"copied": inserted}


@router.get("/companies/{company_id}/budgets/{year}/{month}/health")
async def budget_health(
    company_id: str,
    year: int,
    month: int,
    user: dict = Depends(get_current_user),
):
    """Top 3 categories nearest/over cap (for the dashboard widget)."""
    _validate_ym(year, month)
    data = await get_budgets(company_id, year, month, user=user)
    rows = [r for r in data["rows"] if r["pct"] is not None]
    rows.sort(key=lambda r: r["pct"], reverse=True)
    return {"top": rows[:3], "overall": data["overall"]}
