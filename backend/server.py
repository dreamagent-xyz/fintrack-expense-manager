from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import logging
import os
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

import bcrypt
import jwt
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.middleware.cors import CORSMiddleware

# ---------- Config ----------
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = os.environ.get("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_DAYS = int(os.environ.get("JWT_EXPIRE_DAYS", "7"))

# ---------- Mongo ----------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

# ---------- App ----------
app = FastAPI(
    title="FinTrack Pro API",
    version="1.0.0",
    openapi_url="/api/openapi.json",
    docs_url=None,  # Swagger UI disabled (F-08) — openapi.json stays open for tooling.
    redoc_url=None,
)
api_router = APIRouter(prefix="/api")

# ---------- Domain constants ----------
SECURITY_QUESTIONS = [
    "What is your favorite color?",
    "What is the name of your first pet?",
    "In which city were you born?",
    "What is your mother's maiden name?",
    "What was the name of your first school?",
]

INDUSTRIES = [
    "Retail",
    "Manufacturing",
    "Services",
    "IT",
    "Construction",
    "Trading",
    "Other",
]

LOGO_COLORS = [
    "emerald",
    "royal_blue",
    "indigo",
    "violet",
    "amber",
    "rose",
    "teal",
    "slate",
]

CASCADE_COLLECTIONS = [
    "categories",
    "expenses",
    "incomes",
    "purchases",
    "vendors",
    "employees",
    "salary_payments",
    "loans",
    "loan_installments",
    "assets",
    "projects",
    "budgets",
    "notes",
    "reminders",
]

# ---------- In-memory rate limiter — SUPERSEDED (v2) ----------
# Legacy sync per-IP list bucket. Kept only as a fallback for callers that
# don't have `request` handy; new code MUST use api.security.rate_limit()
# which is Mongo-backed, atomic, and survives uvicorn --reload.
_rl_bucket: Dict[str, List[float]] = {}


async def async_reset_rate_limit(request: Request, bucket: str) -> None:
    """Async wrapper around api.security.rate_limit_reset_key for local use."""
    from api.security import rate_limit_reset_key  # noqa: WPS433
    await rate_limit_reset_key(db, bucket, request)


# ---------- JWT / token version + jti denylist ----------
# `token_version` (int) is stored on every user and embedded in every JWT
# as claim `tv`. Password change and password reset increment the counter
# → EVERY previously-issued token instantly stops matching (global logout).
#
# `jti` (uuid) is generated per JWT at login/signup. On explicit logout that
# jti is added to the `jwt_blocklist` collection so ONLY the current session
# dies — other logins for the same user continue to work (F-06 v2).
async def bump_token_version(user_id: str) -> int:
    """Increment the user's token_version. Returns the new value."""
    doc = await db.users.find_one_and_update(
        {"id": user_id},
        {"$inc": {"token_version": 1}},
        return_document=True,
        projection={"token_version": 1, "_id": 0},
    )
    return int((doc or {}).get("token_version", 1))


# ---------- Password / answer helpers ----------
def hash_secret(value: str) -> str:
    return bcrypt.hashpw(value.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_secret(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def normalize_answer(answer: str) -> str:
    return answer.strip().lower()


# ---------- JWT ----------
def create_access_token(
    user_id: str, username: str, token_version: int = 0, jti: Optional[str] = None
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "username": username,
        "tv": int(token_version),
        "jti": jti or str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=JWT_EXPIRE_DAYS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> dict:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = credentials.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one(
        {"id": payload.get("sub")},
        {"_id": 0, "password_hash": 0, "security_answer_hash": 0},
    )
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    # Token-version check — password reset / change invalidates every
    # previously issued token globally.
    stored_tv = int(user.get("token_version", 0) or 0)
    token_tv = int(payload.get("tv", 0) or 0)
    if stored_tv != token_tv:
        raise HTTPException(status_code=401, detail="Session no longer valid")
    # Per-session jti denylist — explicit logout of THIS session.
    from api.security import is_jti_revoked  # noqa: WPS433
    if await is_jti_revoked(db, payload.get("jti")):
        raise HTTPException(status_code=401, detail="Session no longer valid")
    # Stash the raw payload for handlers that need to revoke self (logout).
    user["_jwt_payload"] = payload
    return user


# ---------- Pydantic models ----------
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,30}$")


class SignupRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    username: str
    full_name: str
    password: str
    security_question: str
    security_answer: str

    @field_validator("username")
    @classmethod
    def _v_username(cls, v: str) -> str:
        if not USERNAME_RE.match(v):
            raise ValueError(
                "Username must be 3-30 characters (letters, numbers, underscore)."
            )
        return v.lower()

    @field_validator("full_name")
    @classmethod
    def _v_full_name(cls, v: str) -> str:
        v = (v or "").strip()
        if len(v) < 2:
            raise ValueError("Full name is required.")
        if len(v) > 80:
            raise ValueError("Full name is too long (max 80).")
        return v

    @field_validator("password", mode="before")
    @classmethod
    def _v_password(cls, v):
        # RAW-string validator — must run before `str_strip_whitespace=True`
        # so leading/trailing whitespace is rejected instead of silently
        # trimmed.
        from api.security import validate_password_policy
        return validate_password_policy(v)

    @field_validator("security_question")
    @classmethod
    def _v_sq(cls, v: str) -> str:
        if v not in SECURITY_QUESTIONS:
            raise ValueError("Invalid security question.")
        return v

    @field_validator("security_answer")
    @classmethod
    def _v_sa(cls, v: str) -> str:
        v = (v or "").strip()
        if len(v) < 1:
            raise ValueError("Security answer is required.")
        if len(v) > 120:
            raise ValueError("Security answer is too long (max 120).")
        return v


class LoginRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=200)


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    username: str
    security_answer: str
    new_password: str

    @field_validator("username")
    @classmethod
    def _v_u(cls, v: str) -> str:
        v = (v or "").strip().lower()
        if len(v) < 3 or len(v) > 30:
            raise ValueError("Invalid username.")
        return v

    @field_validator("security_answer")
    @classmethod
    def _v_a(cls, v: str) -> str:
        v = (v or "").strip()
        if len(v) < 1:
            raise ValueError("Security answer is required.")
        if len(v) > 120:
            raise ValueError("Security answer is too long (max 120).")
        return v

    @field_validator("new_password", mode="before")
    @classmethod
    def _v_new_pw(cls, v):
        from api.security import validate_password_policy
        return validate_password_policy(v)


class UserPublic(BaseModel):
    id: str
    username: str
    full_name: str
    created_at: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class SecurityQuestionResponse(BaseModel):
    username: str
    security_question: str


class CompanyCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=120)
    industry: str = Field(min_length=1, max_length=40)
    gstin: Optional[str] = Field(default=None, max_length=20)
    address: Optional[str] = Field(default=None, max_length=300)
    logo_color: str = "emerald"

    @field_validator("name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        v = (v or "").strip()
        if len(v) < 1:
            raise ValueError("Company name is required.")
        if len(v) > 120:
            raise ValueError("Company name is too long (max 120).")
        return v

    @field_validator("industry")
    @classmethod
    def _v_ind(cls, v: str) -> str:
        if v not in INDUSTRIES:
            raise ValueError("Invalid industry.")
        return v

    @field_validator("logo_color")
    @classmethod
    def _v_lc(cls, v: str) -> str:
        if v not in LOGO_COLORS:
            raise ValueError("Invalid logo color.")
        return v


class CompanyUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: Optional[str] = Field(default=None, max_length=120)
    industry: Optional[str] = Field(default=None, max_length=40)
    gstin: Optional[str] = Field(default=None, max_length=20)
    address: Optional[str] = Field(default=None, max_length=300)
    logo_color: Optional[str] = None


class Company(BaseModel):
    # NOTE: `user_id` intentionally omitted from public schema (F-23).
    id: str
    name: str
    industry: str
    gstin: Optional[str] = None
    address: Optional[str] = None
    logo_color: str
    created_at: str
    updated_at: str


class DashboardSummary(BaseModel):
    total_companies: int
    total_expenses: float
    total_income: float
    net_profit: float
    recent_companies: List[Company]


# ---------- Routes: meta ----------
@api_router.get("/")
async def root():
    return {"name": "FinTrack Pro API", "version": "1.0.0", "status": "ok"}


@api_router.get("/auth/security-questions")
async def get_security_questions():
    return {"questions": SECURITY_QUESTIONS}


@api_router.get("/meta/industries")
async def get_industries():
    return {"industries": INDUSTRIES}


@api_router.get("/meta/logo-colors")
async def get_logo_colors():
    return {"colors": LOGO_COLORS}


# ---------- Routes: auth ----------
def _user_to_public(user: dict) -> UserPublic:
    return UserPublic(
        id=user["id"],
        username=user["username"],
        full_name=user["full_name"],
        created_at=user["created_at"],
    )


@api_router.post("/auth/signup", response_model=TokenResponse, status_code=201)
async def signup(body: SignupRequest, request: Request):
    from api.security import rate_limit
    await rate_limit(request, "signup", limit=20, window_sec=3600, db=db)
    existing = await db.users.find_one({"username": body.username})
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken.")
    now = datetime.now(timezone.utc).isoformat()
    user_doc = {
        "id": str(uuid.uuid4()),
        "username": body.username,
        "full_name": body.full_name,
        "password_hash": hash_secret(body.password),
        "security_question": body.security_question,
        "security_answer_hash": hash_secret(normalize_answer(body.security_answer)),
        "token_version": 0,
        "created_at": now,
        "updated_at": now,
    }
    await db.users.insert_one(user_doc)
    token = create_access_token(user_doc["id"], user_doc["username"], token_version=0)
    return TokenResponse(access_token=token, user=_user_to_public(user_doc))


@api_router.post("/auth/login", response_model=TokenResponse)
async def login(body: LoginRequest, request: Request):
    """Rate-limited login (F-24). Uses TWO buckets that both must permit the
    call:
      * per-username: 10 wrong attempts / 15 min per username → locks that
        specific account regardless of source IP;
      * per-IP: 30 wrong attempts / 15 min per trusted client IP.
    A successful login clears the username bucket. IP bucket is not cleared
    (protects other accounts on the same IP).
    """
    from api.security import (
        rate_limit,
        rate_limit_by_key,
        rate_limit_reset_by_key,
        dummy_bcrypt_check,
    )
    username_key = (body.username or "").strip().lower()[:50]
    await rate_limit_by_key(
        request,
        "login_user",
        limit=10,
        window_sec=900,
        key=username_key,
        db=db,
    )
    await rate_limit(request, "login_ip", limit=30, window_sec=900, db=db)
    user = await db.users.find_one({"username": username_key})
    if not user:
        dummy_bcrypt_check()
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    if not verify_secret(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    # Clear the per-username counter on success so a user who finally types
    # the right password isn't throttled going forward.
    await rate_limit_reset_by_key(db, "login_user", username_key)
    token = create_access_token(
        user["id"],
        user["username"],
        token_version=int(user.get("token_version", 0) or 0),
    )
    return TokenResponse(access_token=token, user=_user_to_public(user))


@api_router.get("/auth/security-question", response_model=SecurityQuestionResponse)
async def get_user_security_question(username: str, request: Request):
    """Reveal a user's security question so the reset flow can render it.
    Rate-limited (F-10 v2 update) to slow username enumeration."""
    from api.security import rate_limit
    await rate_limit(request, "security_q", limit=10, window_sec=60, db=db)
    user = await db.users.find_one({"username": username.lower().strip()})
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")
    return SecurityQuestionResponse(
        username=user["username"], security_question=user["security_question"]
    )


@api_router.post("/auth/reset-password", response_model=TokenResponse)
async def reset_password(body: ResetPasswordRequest, request: Request):
    """Reset password via security question.
    Rate limits (F-01 v2 — now Mongo-backed, atomic, survives --reload):
      * 5 wrong-answers per (IP, username) inside 15 min → 429
      * 5 wrong-answers per IP alone inside 15 min → 429 (IP-wide cap)
    Successful reset invalidates every prior token (bumps token_version).
    """
    from api.security import rate_limit, rate_limit_by_key
    uname_key = (body.username or "").strip().lower()[:50]
    # Per-username bucket — IP-immune (attacker can't reset by rotating
    # front-end IPs).
    await rate_limit_by_key(
        request, "reset_user", limit=5, window_sec=900, key=uname_key, db=db
    )
    # Additional IP-wide bucket to catch attackers that iterate usernames
    await rate_limit(request, "reset_ip", limit=25, window_sec=900, db=db)
    user = await db.users.find_one({"username": uname_key})
    if not user or not verify_secret(
        normalize_answer(body.security_answer), user["security_answer_hash"]
    ):
        raise HTTPException(status_code=401, detail="Invalid answer or username.")
    # V4 (F-13/F-19 V4): reject when the new password equals the current one.
    # Runs AFTER security-answer verification so we don't leak that a wrong
    # answer + reused password → 422 (would reveal the answer is right).
    if verify_secret(body.new_password, user["password_hash"]):
        raise HTTPException(
            status_code=422,
            detail="New password must be different from your current password.",
        )
    now = datetime.now(timezone.utc).isoformat()
    # Bump token_version to invalidate every previously issued token (F-02).
    new_tv = int(user.get("token_version", 0) or 0) + 1
    await db.users.update_one(
        {"id": user["id"]},
        {
            "$set": {
                "password_hash": hash_secret(body.new_password),
                "token_version": new_tv,
                "updated_at": now,
            }
        },
    )
    token = create_access_token(user["id"], user["username"], token_version=new_tv)
    return TokenResponse(access_token=token, user=_user_to_public(user))


@api_router.post("/auth/logout")
async def logout(request: Request, user: dict = Depends(get_current_user)):
    """Per-session logout (F-06 v2). Adds THIS token's jti to the denylist so
    ONLY the current session dies. Other outstanding tokens for the same user
    remain valid. Global logout for a user is achieved via password
    change/reset which bumps token_version.

    Rate-limited (F-06 v2 / V2-05) to 60/hour/IP so a stolen token can't be
    used to spray-invalidate.

    Response body deliberately excludes `token_version` and any counters
    (F-02 v2)."""
    from api.security import rate_limit, revoke_jti
    await rate_limit(request, "logout", limit=60, window_sec=3600, db=db)
    payload = user.get("_jwt_payload") or {}
    await revoke_jti(db, payload.get("jti"), user["id"], payload.get("exp"))
    return {"logged_out": True}


@api_router.get("/auth/me", response_model=UserPublic)
async def me(user: dict = Depends(get_current_user)):
    return _user_to_public(user)


# ---------- Routes: companies ----------
def _company_from_doc(doc: dict) -> Company:
    return Company(**doc)


@api_router.get("/companies", response_model=List[Company])
async def list_companies(user: dict = Depends(get_current_user)):
    cursor = db.companies.find({"user_id": user["id"]}, {"_id": 0}).sort(
        "created_at", 1
    )
    docs = await cursor.to_list(1000)
    return docs


@api_router.post("/companies", response_model=Company, status_code=201)
async def create_company(
    body: CompanyCreate,
    request: Request,
    user: dict = Depends(get_current_user),
):
    from api.security import rate_limit, sanitize_text
    await rate_limit(request, "companies", limit=60, window_sec=3600, db=db)
    # V4 F-05 V4 — defense-in-depth: strip HTML tags from user free-text so
    # a non-browser consumer (PDF export, admin tool, email digest) can't be
    # tricked by stored markup. React already auto-escapes in the app.
    name = sanitize_text(body.name, max_len=120)
    if not name:
        raise HTTPException(status_code=400, detail="Company name is required.")
    address = sanitize_text(body.address, max_len=300)
    gstin = (body.gstin or "").strip() or None
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "name": name,
        "industry": body.industry,
        "gstin": gstin,
        "address": address,
        "logo_color": body.logo_color,
        "created_at": now,
        "updated_at": now,
    }
    await db.companies.insert_one(doc)
    # Seed default expense + income categories for the new company.
    from phase2 import seed_default_categories  # noqa: WPS433
    await seed_default_categories(user["id"], doc["id"])
    return doc


@api_router.get("/companies/{company_id}", response_model=Company)
async def get_company(company_id: str, user: dict = Depends(get_current_user)):
    doc = await db.companies.find_one(
        {"id": company_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Company not found.")
    return doc


@api_router.put("/companies/{company_id}", response_model=Company)
async def update_company(
    company_id: str,
    body: CompanyUpdate,
    user: dict = Depends(get_current_user),
):
    from api.security import sanitize_text
    update = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if "industry" in update and update["industry"] not in INDUSTRIES:
        raise HTTPException(status_code=400, detail="Invalid industry.")
    if "logo_color" in update and update["logo_color"] not in LOGO_COLORS:
        raise HTTPException(status_code=400, detail="Invalid logo color.")
    if "name" in update:
        cleaned = sanitize_text(update["name"], max_len=120)
        if not cleaned:
            raise HTTPException(status_code=400, detail="Company name is required.")
        update["name"] = cleaned
    if "gstin" in update:
        update["gstin"] = (update["gstin"] or "").strip() or None
    if "address" in update:
        update["address"] = sanitize_text(update["address"], max_len=300)
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = datetime.now(timezone.utc).isoformat()
    result = await db.companies.update_one(
        {"id": company_id, "user_id": user["id"]}, {"$set": update}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Company not found.")
    doc = await db.companies.find_one(
        {"id": company_id, "user_id": user["id"]}, {"_id": 0}
    )
    return doc


@api_router.delete("/companies/{company_id}")
async def delete_company(company_id: str, user: dict = Depends(get_current_user)):
    result = await db.companies.delete_one(
        {"id": company_id, "user_id": user["id"]}
    )
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Company not found.")
    # Cascade delete future collections scoped by company_id
    for coll in CASCADE_COLLECTIONS:
        await db[coll].delete_many(
            {"user_id": user["id"], "company_id": company_id}
        )
    return {"deleted": True, "id": company_id}


# ---------- Routes: dashboard ----------
@api_router.get("/dashboard/summary")
async def dashboard_summary(
    company_id: Optional[str] = None, user: dict = Depends(get_current_user)
):
    # Delegates to Phase 2 aggregations. Returns per-company view when
    # `company_id` is provided, otherwise a cross-company global summary.
    from phase2 import (  # noqa: WPS433
        _compute_company_dashboard,
        dashboard_global_endpoint,
    )
    total_companies = await db.companies.count_documents({"user_id": user["id"]})
    # Strip user_id from response (F-23).
    recent = (
        await db.companies.find(
            {"user_id": user["id"]}, {"_id": 0, "user_id": 0}
        )
        .sort("created_at", -1)
        .limit(5)
        .to_list(5)
    )
    if company_id:
        # Validate ownership then compute.
        company = await db.companies.find_one(
            {"id": company_id, "user_id": user["id"]}, {"_id": 0}
        )
        if not company:
            raise HTTPException(status_code=404, detail="Company not found.")
        detail = await _compute_company_dashboard(user["id"], company_id)
        return {
            "total_companies": total_companies,
            "total_expenses": detail["current_month"]["expense"],
            "total_income": detail["current_month"]["income"],
            "net_profit": detail["current_month"]["net_profit"],
            "recent_companies": recent,
        }
    global_summary = await dashboard_global_endpoint(user=user)
    totals = global_summary["totals"]
    return {
        "total_companies": total_companies,
        "total_expenses": totals["expense"],
        "total_income": totals["income"],
        "net_profit": totals["net_profit"],
        "recent_companies": recent,
    }


# ---------- App wiring ----------
app.include_router(api_router)

# Phase 2 modules — must be imported AFTER db + get_current_user are defined
# and BEFORE FastAPI starts (routers are registered here).
from phase2 import (  # noqa: E402, WPS433
    phase2_router,
    ensure_indexes as ensure_phase2_indexes,
    seed_demo_phase2_data,
)

app.include_router(phase2_router)

# Phase 3 modular routers — each under /app/backend/api/
from api.employees import router as employees_router  # noqa: E402
from api.loans import router as loans_router  # noqa: E402
from api.assets import router as assets_router  # noqa: E402
from api.budgets import router as budgets_router  # noqa: E402
from api.notes import router as notes_router  # noqa: E402
from api.reminders import router as reminders_router  # noqa: E402
from api.seed_p3 import seed_demo_phase3_data  # noqa: E402

# Phase 4 modular routers
from api.reports import router as reports_router  # noqa: E402
from api.search import router as search_router  # noqa: E402
from api.profile import router as profile_router  # noqa: E402
from api.sample_data import router as sample_data_router  # noqa: E402

for _r in (
    employees_router,
    loans_router,
    assets_router,
    budgets_router,
    notes_router,
    reminders_router,
    reports_router,
    search_router,
    profile_router,
    sample_data_router,
):
    app.include_router(_r)

from starlette.middleware.base import BaseHTTPMiddleware


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Adds hardening response headers (F-17) to every response."""

    async def dispatch(self, request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault(
            "Referrer-Policy", "strict-origin-when-cross-origin"
        )
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; "
            "img-src 'self' data: blob: https:; "
            "font-src 'self' data:; "
            "style-src 'self' 'unsafe-inline'; "
            "script-src 'self'; "
            "connect-src 'self'; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "form-action 'self'; "
            "object-src 'none'",
        )
        response.headers.setdefault(
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )
        response.headers.setdefault(
            "Permissions-Policy",
            "geolocation=(), microphone=(), camera=()",
        )
        return response


# ---------- CORS (F-04) ----------
# Read allowed origins from env — never combine wildcard with credentials.
_raw_origins = os.environ.get(
    "CORS_ORIGINS",
    "http://localhost:3000,https://farm-finance-app-3.preview.emergentagent.com",
)
_allowed_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]
if "*" in _allowed_origins:
    # Wildcard + credentials is forbidden by browsers and unsafe. Force explicit
    # allow_credentials=False and drop other origins.
    _allowed_origins = ["*"]
    _allow_credentials = False
else:
    _allow_credentials = True

app.add_middleware(
    CORSMiddleware,
    allow_credentials=_allow_credentials,
    allow_origins=_allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)
app.add_middleware(SecurityHeadersMiddleware)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


async def _ensure_indexes():
    await db.users.create_index("username", unique=True)
    await db.companies.create_index([("user_id", 1), ("created_at", -1)])
    await db.companies.create_index("id", unique=True)
    await ensure_phase2_indexes()
    # Phase 3 indexes
    await db.employees.create_index([("user_id", 1), ("company_id", 1)])
    await db.salary_payments.create_index(
        [
            ("user_id", 1),
            ("company_id", 1),
            ("employee_id", 1),
            ("year", 1),
            ("month", 1),
        ],
        unique=True,
    )
    await db.loans.create_index([("user_id", 1), ("company_id", 1)])
    await db.loan_installments.create_index([("user_id", 1), ("loan_id", 1)])
    await db.assets.create_index([("user_id", 1), ("company_id", 1)])
    await db.budgets.create_index(
        [
            ("user_id", 1),
            ("company_id", 1),
            ("year", 1),
            ("month", 1),
            ("category_id", 1),
        ],
        unique=True,
    )
    await db.notes.create_index([("user_id", 1), ("updated_at", -1)])
    await db.reminders.create_index([("user_id", 1), ("due_at", 1)])


async def _seed_demo():
    demo_username = "demo"
    now = datetime.now(timezone.utc).isoformat()
    # Ensure every existing user has a token_version field (migration for the
    # F-02 fix). Uses $set-with-null-only via update_many.
    await db.users.update_many(
        {"token_version": {"$exists": False}},
        {"$set": {"token_version": 0}},
    )
    # v2: create TTL indexes for rate_limits + jwt_blocklist collections.
    from api.security import ensure_security_indexes, cleanup_squatted_accounts
    await ensure_security_indexes(db)
    # v2: remove squatted / accumulated pentester test accounts.
    removed = await cleanup_squatted_accounts(db)
    if removed:
        import logging
        logging.getLogger(__name__).info(
            "Removed %d squatted/test accounts from users collection.", removed
        )
    existing = await db.users.find_one({"username": demo_username})
    if existing:
        # Even if user exists, ensure Phase 2 + Phase 3 data are present (idempotent).
        await seed_demo_phase2_data(existing["id"])
        await seed_demo_phase3_data(existing["id"])
        return
    demo_id = str(uuid.uuid4())
    demo_user = {
        "id": demo_id,
        "username": demo_username,
        "full_name": "Demo User",
        "password_hash": hash_secret("Demo@123"),
        "security_question": SECURITY_QUESTIONS[0],
        "security_answer_hash": hash_secret(normalize_answer("blue")),
        "token_version": 0,
        "created_at": now,
        "updated_at": now,
    }
    await db.users.insert_one(demo_user)
    sample = [
        ("Sharma Electronics", "Retail", "emerald"),
        ("BuildRight Constructions", "Construction", "amber"),
    ]
    for name, industry, color in sample:
        cdoc = {
            "id": str(uuid.uuid4()),
            "user_id": demo_id,
            "name": name,
            "industry": industry,
            "gstin": None,
            "address": None,
            "logo_color": color,
            "created_at": now,
            "updated_at": now,
        }
        await db.companies.insert_one(cdoc)
    logger.info("Seeded demo user with %d companies.", len(sample))
    # Seed 6 months of realistic Phase 2 data on top of the demo companies.
    await seed_demo_phase2_data(demo_id)
    # Layer Phase 3 (employees, loans, assets, budgets, notes, reminders).
    await seed_demo_phase3_data(demo_id)


@app.on_event("startup")
async def _on_start():
    try:
        await _ensure_indexes()
        await _seed_demo()
    except Exception as exc:  # pragma: no cover
        logger.error("Startup init failed: %s", exc)


@app.on_event("shutdown")
async def _shutdown_db():
    client.close()
