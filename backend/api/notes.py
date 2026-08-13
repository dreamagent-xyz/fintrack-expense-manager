"""Notes — user-level (across companies) or company-scoped."""

from __future__ import annotations

import re
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, field_validator

from server import db, get_current_user
from phase2 import _now

router = APIRouter(prefix="/api")

NOTE_COLORS = ["emerald", "amber", "rose", "indigo", "slate"]


class NoteBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str
    body: str = ""
    color_tag: str = "emerald"
    is_pinned: bool = False
    company_id: Optional[str] = None

    @field_validator("title")
    @classmethod
    def _v_title(cls, v):
        if not v:
            raise ValueError("Title required.")
        return v[:200]

    @field_validator("color_tag")
    @classmethod
    def _v_color(cls, v):
        if v not in NOTE_COLORS:
            raise ValueError(f"Color must be one of {NOTE_COLORS}.")
        return v


class NoteUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: Optional[str] = None
    body: Optional[str] = None
    color_tag: Optional[str] = None
    is_pinned: Optional[bool] = None
    company_id: Optional[str] = None


class Note(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: Optional[str] = None
    title: str
    body: str
    color_tag: str
    is_pinned: bool
    created_at: str
    updated_at: str


@router.get("/notes", response_model=List[Note])
async def list_notes(
    company_id: Optional[str] = None,
    color: Optional[str] = None,
    search: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    q: Dict[str, Any] = {"user_id": user["id"]}
    if company_id:
        # Include general notes + this-company notes
        q["$or"] = [{"company_id": None}, {"company_id": company_id}]
    if color:
        q["color_tag"] = color
    if search:
        q["title"] = {"$regex": re.escape(search), "$options": "i"}
    docs = await db.notes.find(q, {"_id": 0}).to_list(1000)
    docs.sort(
        key=lambda n: (not n.get("is_pinned"), -0 if not n.get("updated_at") else 0)
    )
    # Sort: pinned first, then updated_at desc
    docs.sort(
        key=lambda n: (0 if n.get("is_pinned") else 1, -1 * _epoch(n.get("updated_at", "")))
    )
    return docs


def _epoch(iso: str) -> int:
    from datetime import datetime, timezone
    try:
        return int(datetime.fromisoformat(iso).timestamp())
    except Exception:
        return 0


@router.post("/notes", response_model=Note, status_code=201)
async def create_note(body: NoteBase, user: dict = Depends(get_current_user)):
    from api.security import sanitize_text
    if body.company_id:
        c = await db.companies.find_one(
            {"id": body.company_id, "user_id": user["id"]}
        )
        if not c:
            raise HTTPException(status_code=400, detail="Invalid company.")
    # V4 F-05 V4 — sanitize title + body on write. React auto-escapes on
    # display, but PDF/CSV/email consumers won't; strip tags at the boundary.
    title = sanitize_text(body.title, max_len=200)
    if not title:
        raise HTTPException(status_code=400, detail="Title required.")
    body_clean = sanitize_text(body.body, max_len=5000) or ""
    now = _now()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": body.company_id or None,
        "title": title,
        "body": body_clean,
        "color_tag": body.color_tag,
        "is_pinned": bool(body.is_pinned),
        "created_at": now,
        "updated_at": now,
    }
    await db.notes.insert_one(doc)
    return doc


@router.put("/notes/{note_id}", response_model=Note)
async def update_note(
    note_id: str, body: NoteUpdate, user: dict = Depends(get_current_user)
):
    from api.security import sanitize_text
    existing = await db.notes.find_one(
        {"id": note_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Note not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    if "title" in raw:
        val = sanitize_text(raw["title"], max_len=200)
        if not val:
            raise HTTPException(status_code=400, detail="Title required.")
        update["title"] = val
    if "body" in raw:
        update["body"] = sanitize_text(raw["body"], max_len=5000) or ""
    if "color_tag" in raw and raw["color_tag"]:
        if raw["color_tag"] not in NOTE_COLORS:
            raise HTTPException(status_code=400, detail="Invalid color.")
        update["color_tag"] = raw["color_tag"]
    if "is_pinned" in raw and raw["is_pinned"] is not None:
        update["is_pinned"] = bool(raw["is_pinned"])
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
    await db.notes.update_one(
        {"id": note_id, "user_id": user["id"]}, {"$set": update}
    )
    return {**existing, **update}


@router.patch("/notes/{note_id}/pin", response_model=Note)
async def toggle_pin(note_id: str, user: dict = Depends(get_current_user)):
    existing = await db.notes.find_one(
        {"id": note_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Note not found.")
    new_val = not bool(existing.get("is_pinned"))
    now = _now()
    await db.notes.update_one(
        {"id": note_id, "user_id": user["id"]},
        {"$set": {"is_pinned": new_val, "updated_at": now}},
    )
    return {**existing, "is_pinned": new_val, "updated_at": now}


@router.delete("/notes/{note_id}")
async def delete_note(note_id: str, user: dict = Depends(get_current_user)):
    res = await db.notes.delete_one({"id": note_id, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Note not found.")
    return {"deleted": True, "id": note_id}
