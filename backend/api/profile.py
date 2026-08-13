"""Phase 4 — Profile endpoints (v2 hardened).

* ``PATCH /api/auth/profile`` — update full_name (length capped).
* ``POST  /api/auth/change-password`` — requires current password, enforces
  the shared password policy (F-13/F-19), bumps ``token_version`` so every
  previously-issued token is invalidated (F-02), and is rate-limited to
  10 attempts / 15 min per (IP, user-id) (F-25 / V2-10).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator

from server import (
    db,
    get_current_user,
    hash_secret,
    verify_secret,
    create_access_token,
    bump_token_version,
)
from api.security import (
    validate_password_policy,
    rate_limit_by_key,
    revoke_jti,
)

router = APIRouter(prefix="/api")


class UpdateProfileBody(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    full_name: str = Field(min_length=2, max_length=80)

    @field_validator("full_name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        v = (v or "").strip()
        if len(v) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return v[:80]


class ChangePasswordBody(BaseModel):
    # Note: NO str_strip_whitespace here — we validate the raw new_password
    # so leading/trailing whitespace is rejected instead of silently trimmed.
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=1, max_length=200)

    @field_validator("new_password", mode="before")
    @classmethod
    def _v_new(cls, v):
        return validate_password_policy(v)


@router.patch("/auth/profile")
async def update_profile(
    body: UpdateProfileBody, user: dict = Depends(get_current_user)
):
    now = datetime.now(timezone.utc).isoformat()
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"full_name": body.full_name, "updated_at": now}},
    )
    return {
        "id": user["id"],
        "username": user["username"],
        "full_name": body.full_name,
        "updated_at": now,
    }


@router.post("/auth/change-password")
async def change_password(
    body: ChangePasswordBody,
    request: Request,
    user: dict = Depends(get_current_user),
):
    # F-25 / V2-10 — rate limit per user-id (IP-immune, since our
    # ingress rotates client IPs across pods) — 10 attempts / 15 min.
    await rate_limit_by_key(
        request,
        "change_pw",
        limit=10,
        window_sec=900,
        key=user["id"],
        db=db,
    )
    fresh = await db.users.find_one({"id": user["id"]})
    if not fresh:
        raise HTTPException(status_code=404, detail="User not found.")
    if not verify_secret(body.current_password, fresh["password_hash"]):
        raise HTTPException(status_code=401, detail="Current password incorrect.")
    # V4 (F-13/F-19 V4): reject when the new password equals the stored one
    # (bcrypt compare covers the case where the plaintext strings differ by
    # trimming/encoding but hash to the same secret).
    if body.current_password == body.new_password or verify_secret(
        body.new_password, fresh["password_hash"]
    ):
        raise HTTPException(
            status_code=422,
            detail="New password must be different from your current password.",
        )
    now = datetime.now(timezone.utc).isoformat()
    await db.users.update_one(
        {"id": user["id"]},
        {
            "$set": {
                "password_hash": hash_secret(body.new_password),
                "updated_at": now,
            }
        },
    )
    # Invalidate every previously issued token including the one making this
    # request (F-02). Also revoke the current jti explicitly so it can never
    # be reused even if token_version were rolled back. Return a fresh token
    # so the caller stays logged in.
    payload = user.get("_jwt_payload") or {}
    if payload.get("jti"):
        await revoke_jti(db, payload["jti"], user["id"], payload.get("exp"))
    new_tv = await bump_token_version(user["id"])
    new_jti = str(uuid.uuid4())
    token = create_access_token(
        user["id"], user["username"], token_version=new_tv, jti=new_jti
    )
    # V2 F-02 note: response deliberately does NOT include token_version.
    return {
        "changed": True,
        "updated_at": now,
        "access_token": token,
        "token_type": "bearer",
    }
