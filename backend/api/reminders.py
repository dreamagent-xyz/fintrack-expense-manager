"""Reminders — user-level with optional company link."""

from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, field_validator

from server import db, get_current_user
from phase2 import _now

router = APIRouter(prefix="/api")

REMINDER_TYPES = ["Payment", "EMI", "Salary", "Renewal", "GST", "Other"]
REMINDER_STATUSES = ["Pending", "Done"]


class ReminderBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str
    due_at: str  # ISO datetime (YYYY-MM-DDTHH:MM)
    reminder_type: str = "Other"
    company_id: Optional[str] = None
    linked_entity_type: Optional[str] = None
    linked_entity_id: Optional[str] = None
    status: str = "Pending"
    notes: Optional[str] = None

    @field_validator("title")
    @classmethod
    def _v_title(cls, v):
        if not v:
            raise ValueError("Title required.")
        return v[:200]

    @field_validator("due_at")
    @classmethod
    def _v_due(cls, v):
        # Accept 'YYYY-MM-DDTHH:MM' or 'YYYY-MM-DD'
        v = v.strip()
        if len(v) == 10:
            v = v + "T09:00"
        try:
            datetime.fromisoformat(v.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValueError(f"Invalid due_at: {exc}")
        return v

    @field_validator("reminder_type")
    @classmethod
    def _v_type(cls, v):
        if v not in REMINDER_TYPES:
            raise ValueError(f"Type must be one of {REMINDER_TYPES}.")
        return v

    @field_validator("status")
    @classmethod
    def _v_status(cls, v):
        if v not in REMINDER_STATUSES:
            raise ValueError(f"Status must be one of {REMINDER_STATUSES}.")
        return v


class ReminderUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: Optional[str] = None
    due_at: Optional[str] = None
    reminder_type: Optional[str] = None
    company_id: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class Reminder(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: Optional[str] = None
    company_name: Optional[str] = None
    title: str
    due_at: str
    reminder_type: str
    linked_entity_type: Optional[str] = None
    linked_entity_id: Optional[str] = None
    status: str
    notes: Optional[str] = None
    created_at: str
    updated_at: str


def _classify(due_at_iso: str, today: date) -> str:
    """Return 'overdue' | 'today' | 'upcoming'."""
    try:
        d = datetime.fromisoformat(due_at_iso.replace("Z", "+00:00")).date()
    except Exception:
        return "upcoming"
    if d < today:
        return "overdue"
    if d == today:
        return "today"
    return "upcoming"


async def _enrich_company_name(rows: List[dict], user_id: str) -> List[dict]:
    cids = {r.get("company_id") for r in rows if r.get("company_id")}
    if not cids:
        for r in rows:
            r["company_name"] = None
        return rows
    cs = await db.companies.find(
        {"id": {"$in": list(cids)}, "user_id": user_id}, {"_id": 0, "id": 1, "name": 1}
    ).to_list(1000)
    m = {c["id"]: c["name"] for c in cs}
    for r in rows:
        r["company_name"] = m.get(r.get("company_id"))
    return rows


@router.get("/reminders")
async def list_reminders(
    company_id: Optional[str] = None,
    include_done: bool = False,
    user: dict = Depends(get_current_user),
):
    q: Dict[str, Any] = {"user_id": user["id"]}
    if company_id:
        q["$or"] = [{"company_id": None}, {"company_id": company_id}]
    if not include_done:
        q["status"] = "Pending"
    docs = (
        await db.reminders.find(q, {"_id": 0})
        .sort("due_at", 1)
        .to_list(1000)
    )
    docs = await _enrich_company_name(docs, user["id"])
    today = date.today()
    buckets = {"overdue": [], "today": [], "upcoming": [], "done": []}
    for r in docs:
        if r["status"] == "Done":
            buckets["done"].append(r)
            continue
        buckets[_classify(r["due_at"], today)].append(r)
    if include_done:
        done_docs = (
            await db.reminders.find(
                {**{k: v for k, v in q.items() if k != "status"}, "status": "Done"},
                {"_id": 0},
            )
            .sort("due_at", -1)
            .limit(50)
            .to_list(50)
        )
        buckets["done"] = await _enrich_company_name(done_docs, user["id"])
    return buckets


@router.get("/reminders/bell")
async def bell(user: dict = Depends(get_current_user)):
    today = date.today()
    tomorrow = date.fromordinal(today.toordinal() + 1)
    pending = (
        await db.reminders.find(
            {"user_id": user["id"], "status": "Pending"}, {"_id": 0}
        )
        .sort("due_at", 1)
        .to_list(1000)
    )
    pending = await _enrich_company_name(pending, user["id"])
    filtered = []
    for r in pending:
        c = _classify(r["due_at"], today)
        if c in ("overdue", "today"):
            filtered.append(r)
    return {"count": len(filtered), "items": filtered[:10]}


@router.post("/reminders", response_model=Reminder, status_code=201)
async def create_reminder(
    body: ReminderBase, user: dict = Depends(get_current_user)
):
    from api.security import sanitize_text
    if body.company_id:
        c = await db.companies.find_one(
            {"id": body.company_id, "user_id": user["id"]}
        )
        if not c:
            raise HTTPException(status_code=400, detail="Invalid company.")
    # V4 F-05 V4 — sanitize free-text on write.
    title = sanitize_text(body.title, max_len=200)
    if not title:
        raise HTTPException(status_code=400, detail="Title required.")
    notes_clean = sanitize_text(body.notes, max_len=1000)
    now = _now()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": body.company_id or None,
        "title": title,
        "due_at": body.due_at,
        "reminder_type": body.reminder_type,
        "linked_entity_type": body.linked_entity_type,
        "linked_entity_id": body.linked_entity_id,
        "status": body.status,
        "notes": notes_clean,
        "created_at": now,
        "updated_at": now,
    }
    await db.reminders.insert_one(doc)
    doc["company_name"] = None
    return doc


@router.put("/reminders/{reminder_id}", response_model=Reminder)
async def update_reminder(
    reminder_id: str,
    body: ReminderUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.reminders.find_one(
        {"id": reminder_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    if "title" in raw:
        from api.security import sanitize_text
        val = sanitize_text(raw["title"], max_len=200)
        if not val:
            raise HTTPException(status_code=400, detail="Title required.")
        update["title"] = val
    if "due_at" in raw and raw["due_at"]:
        v = raw["due_at"].strip()
        if len(v) == 10:
            v = v + "T09:00"
        try:
            datetime.fromisoformat(v.replace("Z", "+00:00"))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid due_at: {exc}")
        update["due_at"] = v
    if "reminder_type" in raw and raw["reminder_type"]:
        if raw["reminder_type"] not in REMINDER_TYPES:
            raise HTTPException(status_code=400, detail="Invalid type.")
        update["reminder_type"] = raw["reminder_type"]
    if "status" in raw and raw["status"]:
        if raw["status"] not in REMINDER_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid status.")
        update["status"] = raw["status"]
    if "notes" in raw:
        from api.security import sanitize_text
        update["notes"] = sanitize_text(raw["notes"], max_len=1000)
    if "company_id" in raw:
        cid = raw["company_id"] or None
        if cid:
            c = await db.companies.find_one(
                {"id": cid, "user_id": user["id"]}
            )
            if not c:
                raise HTTPException(status_code=400, detail="Invalid company.")
        update["company_id"] = cid
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = _now()
    await db.reminders.update_one(
        {"id": reminder_id, "user_id": user["id"]}, {"$set": update}
    )
    merged = {**existing, **update}
    (out,) = await _enrich_company_name([merged], user["id"])
    return out


@router.patch("/reminders/{reminder_id}/done", response_model=Reminder)
async def mark_done(
    reminder_id: str, user: dict = Depends(get_current_user)
):
    existing = await db.reminders.find_one(
        {"id": reminder_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    new_status = "Pending" if existing["status"] == "Done" else "Done"
    now = _now()
    await db.reminders.update_one(
        {"id": reminder_id, "user_id": user["id"]},
        {"$set": {"status": new_status, "updated_at": now}},
    )
    merged = {**existing, "status": new_status, "updated_at": now}
    (out,) = await _enrich_company_name([merged], user["id"])
    return out


@router.delete("/reminders/{reminder_id}")
async def delete_reminder(
    reminder_id: str, user: dict = Depends(get_current_user)
):
    res = await db.reminders.delete_one(
        {"id": reminder_id, "user_id": user["id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    return {"deleted": True, "id": reminder_id}
