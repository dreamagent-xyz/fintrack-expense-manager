"""Phase 4 — Global search endpoint.

``GET /api/search?q=...&company_id=...`` searches across the active company
(if given) or across all of the user's companies for expenses, incomes,
purchases, vendors, employees, loans, assets, projects, notes and reminders.

The response groups results by entity type with a per-type limit so the UI
can render the Cmd/Ctrl+K modal cleanly without pagination.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query

from server import db, get_current_user

router = APIRouter(prefix="/api")

PER_TYPE_LIMIT = 5


def _regex_scope(q: str) -> Dict[str, Any]:
    return {"$regex": re.escape(q), "$options": "i"}


async def _search_collection(
    collection: str,
    scope: Dict[str, Any],
    fields: List[str],
    q: str,
    limit: int = PER_TYPE_LIMIT,
) -> List[Dict[str, Any]]:
    if not q:
        return []
    r = _regex_scope(q)
    query = {**scope, "$or": [{f: r} for f in fields]}
    return await db[collection].find(query, {"_id": 0}).limit(limit).to_list(limit)


@router.get("/search")
async def global_search(
    q: str = Query("", min_length=0, max_length=100),
    company_id: Optional[str] = Query(None),
    user: dict = Depends(get_current_user),
):
    q = (q or "").strip()
    if not q:
        return {"query": "", "total": 0, "groups": []}

    base: Dict[str, Any] = {"user_id": user["id"]}
    if company_id:
        base_with_company = {**base, "company_id": company_id}
    else:
        base_with_company = base

    # Search each collection in parallel-ish (single event loop, but sequential
    # awaits are already fast for our data volume).
    expenses = await _search_collection(
        "expenses", base_with_company, ["title", "notes"], q
    )
    incomes = await _search_collection(
        "incomes", base_with_company, ["title", "notes"], q
    )
    purchases = await _search_collection(
        "purchases", base_with_company, ["item", "notes", "invoice_number", "vendor_name"], q
    )
    vendors = await _search_collection(
        "vendors", base_with_company, ["name", "contact_person", "phone", "email"], q
    )
    employees = await _search_collection(
        "employees",
        base_with_company,
        ["name", "designation", "department", "email", "phone"],
        q,
    )
    loans = await _search_collection(
        "loans", base_with_company, ["party_name", "notes"], q
    )
    assets = await _search_collection(
        "assets",
        base_with_company,
        ["name", "location", "doc_number", "notes"],
        q,
    )
    projects = await _search_collection(
        "projects", base_with_company, ["name", "client", "notes"], q
    )
    # Notes + Reminders are user-scoped, not company-scoped in isolation.
    notes = await _search_collection(
        "notes", base, ["title", "body"], q
    )
    reminders = await _search_collection(
        "reminders", base, ["title", "notes"], q
    )

    def _shape(items: List[Dict[str, Any]], title_key: str, sub_keys: List[str]) -> List[Dict[str, Any]]:
        out = []
        for it in items:
            sub = None
            for k in sub_keys:
                if it.get(k):
                    sub = str(it[k])
                    break
            title_val = it.get(title_key) or it.get("item") or it.get("title") or it.get("name") or "(untitled)"
            out.append(
                {
                    "id": it["id"],
                    "title": str(title_val),
                    "subtitle": sub,
                    "company_id": it.get("company_id"),
                    "amount": it.get("amount") or it.get("total") or it.get("purchase_cost") or it.get("monthly_salary"),
                    "date": it.get("date") or it.get("purchase_date") or it.get("join_date") or it.get("due_at"),
                }
            )
        return out

    groups = [
        {
            "type": "expense",
            "label": "Expenses",
            "route_prefix": "/expenses",
            "items": _shape(expenses, "title", ["notes"]),
        },
        {
            "type": "income",
            "label": "Income",
            "route_prefix": "/income",
            "items": _shape(incomes, "title", ["notes"]),
        },
        {
            "type": "purchase",
            "label": "Purchases",
            "route_prefix": "/purchases",
            "items": _shape(purchases, "item", ["invoice_number", "vendor_name", "notes"]),
        },
        {
            "type": "vendor",
            "label": "Vendors",
            "route_prefix": "/purchases",
            "items": _shape(vendors, "name", ["contact_person", "phone", "email"]),
        },
        {
            "type": "employee",
            "label": "Employees",
            "route_prefix": "/employees",
            "items": _shape(employees, "name", ["designation", "department", "email"]),
        },
        {
            "type": "loan",
            "label": "Loans",
            "route_prefix": "/loans",
            "items": [
                {
                    **s,
                    "route": f"/loans/{it['id']}",
                }
                for s, it in zip(_shape(loans, "party_name", ["notes"]), loans)
            ],
        },
        {
            "type": "asset",
            "label": "Assets",
            "route_prefix": "/assets",
            "items": _shape(assets, "name", ["location", "notes"]),
        },
        {
            "type": "project",
            "label": "Projects",
            "route_prefix": "/projects",
            "items": [
                {
                    **s,
                    "route": f"/projects/{it['id']}",
                }
                for s, it in zip(_shape(projects, "name", ["client", "notes"]), projects)
            ],
        },
        {
            "type": "note",
            "label": "Notes",
            "route_prefix": "/notes",
            "items": _shape(notes, "title", ["body"]),
        },
        {
            "type": "reminder",
            "label": "Reminders",
            "route_prefix": "/reminders",
            "items": _shape(reminders, "title", ["notes"]),
        },
    ]
    groups = [g for g in groups if g["items"]]
    total = sum(len(g["items"]) for g in groups)
    return {"query": q, "total": total, "groups": groups}
