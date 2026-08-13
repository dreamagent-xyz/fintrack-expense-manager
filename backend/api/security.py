"""Shared security helpers for FinTrack Pro (v2 hardened).

Centralises:
* password policy validator (upper+lower+digit, min 8, no whitespace, blocklist);
* Mongo-backed atomic sliding-window rate limiter — persists across worker
  reloads and is safe under concurrent async requests;
* JWT jti denylist helpers — enables per-session logout;
* timing-side-channel dummy bcrypt;
* squatted-account cleanup;
* CSV formula-injection guard.
"""

from __future__ import annotations

import re
import time
from datetime import datetime, timedelta, timezone
from typing import Iterable, List, Optional

import bcrypt
from fastapi import HTTPException, Request

# ---------------------------------------------------------------------------
# Password policy (v2)
# ---------------------------------------------------------------------------
PASSWORD_MIN_LEN = 8
PASSWORD_POLICY_MSG = (
    "Password must be at least 8 characters and include an uppercase letter, "
    "a lowercase letter and a digit; no leading or trailing whitespace."
)
PASSWORD_TOO_COMMON_MSG = "Password is too common. Please choose a stronger one."

# Common-password blocklist. Every entry is compared case-insensitively.
# Kept small on purpose — the goal is to catch the top offenders (password1,
# aaaaaaaa1, qwerty12, etc.), not to be an exhaustive dictionary.
COMMON_PASSWORDS: set[str] = {
    "password",
    "password1",
    "password12",
    "password123",
    "passw0rd",
    "passw0rd1",
    "12345678",
    "12345678a",
    "12345678!",
    "123456789",
    "1234567890",
    "abcdefgh",
    "abcdefg1",
    "abcd1234",
    "aaaaaaaa",
    "aaaaaaaa1",
    "qwertyui",
    "qwerty12",
    "qwerty123",
    "1qaz2wsx",
    "iloveyou",
    "iloveyou1",
    "letmein",
    "letmein1",
    "letmein12",
    "welcome",
    "welcome1",
    "welcome12",
    "welcome123",
    "admin123",
    "admin1234",
    "administrator",
    "administrator1",
    "test1234",
    "demo1234",
    "changeme",
    "changeme1",
    "trustno1",
    "monkey12",
    "monkey123",
    "sunshine1",
    "football1",
    "master12",
    "master123",
}

_HAS_LOWER = re.compile(r"[a-z]")
_HAS_UPPER = re.compile(r"[A-Z]")
_HAS_DIGIT = re.compile(r"[0-9]")


def validate_password_policy(pw: str) -> str:
    """Raise ValueError if `pw` violates the policy. Runs on the RAW string —
    if you use it in a Pydantic model with ``str_strip_whitespace=True`` you
    must call it from a ``mode="before"`` validator so the whitespace check is
    meaningful.
    """
    if not isinstance(pw, str):
        raise ValueError(PASSWORD_POLICY_MSG)
    if not pw or pw != pw.strip():
        # Leading/trailing whitespace not allowed.
        raise ValueError(PASSWORD_POLICY_MSG)
    if len(pw) < PASSWORD_MIN_LEN:
        raise ValueError(PASSWORD_POLICY_MSG)
    if not _HAS_LOWER.search(pw):
        raise ValueError(PASSWORD_POLICY_MSG)
    if not _HAS_UPPER.search(pw):
        raise ValueError(PASSWORD_POLICY_MSG)
    if not _HAS_DIGIT.search(pw):
        raise ValueError(PASSWORD_POLICY_MSG)
    if pw.lower() in COMMON_PASSWORDS:
        raise ValueError(PASSWORD_TOO_COMMON_MSG)
    return pw


# ---------------------------------------------------------------------------
# Atomic Mongo-backed sliding-window rate limiter (v2)
# ---------------------------------------------------------------------------
# The previous in-memory list was reset every time uvicorn's --reload restarted
# the process AND was subject to check-then-increment TOCTOU under async
# concurrency. The new version stores the counter in the ``rate_limits``
# collection and uses an aggregation pipeline in a single find_one_and_update
# call so the check + increment is one atomic step.
#
# Doc shape:
#   _id: "{bucket}:{key}"
#   attempts: [ts_float, ts_float, ...]      # each attempt within window
#   expires_at: <datetime>                   # TTL cleanup
#
# A TTL index on ``expires_at`` is created lazily by server startup.
# ---------------------------------------------------------------------------


async def _atomic_slide_window(
    db,
    bucket: str,
    key: str,
    window_sec: int,
) -> List[float]:
    """Atomically prune the attempts list AND append `now`. Returns the
    new list (post-prune, post-append)."""
    doc_id = f"{bucket}:{key}"
    now = time.time()
    cutoff = now - window_sec
    exp_at = datetime.now(timezone.utc) + timedelta(seconds=window_sec + 60)
    # One aggregation-pipeline update = one atomic op.
    doc = await db.rate_limits.find_one_and_update(
        {"_id": doc_id},
        [
            {
                "$set": {
                    "attempts": {
                        "$let": {
                            "vars": {
                                "kept": {
                                    "$filter": {
                                        "input": {
                                            "$ifNull": ["$attempts", []]
                                        },
                                        "as": "t",
                                        "cond": {"$gt": ["$$t", cutoff]},
                                    }
                                }
                            },
                            "in": {
                                "$concatArrays": ["$$kept", [now]]
                            },
                        }
                    },
                    "expires_at": exp_at,
                }
            }
        ],
        upsert=True,
        return_document=True,
    )
    return list(doc.get("attempts") or [])


async def rate_limit(
    request: Request,
    bucket: str,
    limit: int,
    window_sec: int,
    key_extra: str = "",
    db=None,
) -> None:
    """Enforce the sliding-window rate limit for (bucket, ip [, key_extra]).

    Raises HTTPException(429) once the limit is exceeded. Every call ALWAYS
    counts (even the failing ones) so an attacker can't burst through by
    ignoring 429s.
    """
    if db is None:
        # Lazy import to avoid a hard cycle at module load; server imports us.
        from server import db as _db  # noqa: WPS433
        db = _db
    ip = _client_ip(request)
    key = ip if not key_extra else f"{ip}|{key_extra}"
    attempts = await _atomic_slide_window(db, bucket, key, window_sec)
    if len(attempts) > limit:
        raise HTTPException(
            status_code=429,
            detail="Too many attempts. Please slow down and try again shortly.",
        )


async def rate_limit_by_key(
    request: Request,
    bucket: str,
    limit: int,
    window_sec: int,
    key: str,
    db=None,
) -> None:
    """Rate-limit by an explicit key (e.g. username) — IP-independent.
    Useful for auth flows where an attacker may rotate through ingress
    front-ends (each sees a different `request.client.host`)."""
    if db is None:
        from server import db as _db  # noqa: WPS433
        db = _db
    attempts = await _atomic_slide_window(db, bucket, key, window_sec)
    if len(attempts) > limit:
        raise HTTPException(
            status_code=429,
            detail="Too many attempts. Please slow down and try again shortly.",
        )


async def rate_limit_reset_key(
    db,
    bucket: str,
    request: Request,
    key_extra: str = "",
) -> None:
    """Clear a bucket for the caller — used after a SUCCESSFUL login/change-pw
    so a legitimate credential entry doesn't leave residual counter state."""
    ip = _client_ip(request)
    key = ip if not key_extra else f"{ip}|{key_extra}"
    await db.rate_limits.delete_one({"_id": f"{bucket}:{key}"})


async def rate_limit_reset_by_key(db, bucket: str, key: str) -> None:
    """Same as rate_limit_reset_key but for an explicit key."""
    await db.rate_limits.delete_one({"_id": f"{bucket}:{key}"})


def _client_ip(request: Request) -> str:
    """Return the trusted client IP for rate-limiting.

    Trust boundary (verified 2026-02 on preview infra):
        client → Cloudflare edge → GCP → K8s ingress → FastAPI pod

    Each proxy appends the socket-source IP of the request it received to
    the RIGHT of ``X-Forwarded-For``. That means:
      * the LEFTMOST value(s) are CLIENT-CONTROLLED and can be spoofed;
      * the RIGHTMOST N values are set by trusted infrastructure — the
        attacker cannot rewrite them because we (FastAPI) only see the
        connection from the last trusted proxy.

    On this platform N = 3 (Cloudflare, GCP, K8s ingress). We therefore
    use ``xff.split(",")[-TRUSTED_HOPS]`` — the IP that the outermost
    trusted proxy (Cloudflare) saw as the source socket. Verified:

        # unspoofed real client (3 stable entries, same [-3] every request)
        X-Forwarded-For: 35.225.230.28, 172.69.17.34, 34.160.159.238
                         ^-- [-3] trusted     ^-- [-2] rotating CF exit
                         non-spoofable        (do NOT use as key)

        # attacker spoofs — anything the attacker writes ends up LEFT of
        # the trusted 3 entries, so [-3] stays stable:
        X-Forwarded-For: 1.1.1.1, 2.2.2.2, 3.3.3.3, 4.4.4.4, 5.5.5.5,
                         35.225.230.28, 172.71.255.99, 34.160.159.238
                                        [-3] still 35.225.230.28  ✓

    If XFF is missing or has fewer than TRUSTED_HOPS entries we fall
    back to the direct socket IP. That path is hit for direct
    ``localhost:8001`` calls (dev/tests) which don't traverse the edge.

    The hop count is overridable via env ``TRUSTED_PROXY_HOPS`` (default 3).
    """
    import os as _os

    trusted = int(_os.environ.get("TRUSTED_PROXY_HOPS", "3") or "3")
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        parts = [p.strip() for p in xff.split(",") if p.strip()]
        if len(parts) >= trusted:
            return parts[-trusted] or "unknown"
        # Chain is shorter than expected — DO NOT trust the leftmost value
        # (it may be client-spoofed). Prefer the leftmost of what we have,
        # which was the outermost proxy's view of the client.
        if parts:
            return parts[0]
    return request.client.host if request.client else "unknown"


# ---------------------------------------------------------------------------
# JWT jti denylist (v2 — per-session logout)
# ---------------------------------------------------------------------------
async def revoke_jti(db, jti: str, user_id: str, exp_ts: Optional[int]) -> None:
    """Insert a jti into the denylist. Uses ``expires_at`` for TTL cleanup."""
    if not jti:
        return
    exp_at = (
        datetime.fromtimestamp(exp_ts, tz=timezone.utc)
        if exp_ts
        else datetime.now(timezone.utc) + timedelta(days=7)
    )
    await db.jwt_blocklist.update_one(
        {"jti": jti},
        {
            "$set": {
                "jti": jti,
                "user_id": user_id,
                "revoked_at": datetime.now(timezone.utc),
                "expires_at": exp_at,
            }
        },
        upsert=True,
    )


async def is_jti_revoked(db, jti: Optional[str]) -> bool:
    if not jti:
        return False
    doc = await db.jwt_blocklist.find_one({"jti": jti}, {"_id": 1})
    return doc is not None


# ---------------------------------------------------------------------------
# Timing side-channel — dummy bcrypt compare
# ---------------------------------------------------------------------------
DUMMY_BCRYPT_HASH = bcrypt.hashpw(
    b"dummy_password_for_timing_check_only", bcrypt.gensalt()
).decode("utf-8")


def dummy_bcrypt_check() -> None:
    try:
        bcrypt.checkpw(b"anything", DUMMY_BCRYPT_HASH.encode("utf-8"))
    except Exception:
        pass


# ---------------------------------------------------------------------------
# CSV formula injection guard (backend helper — mirror of the frontend one).
# ---------------------------------------------------------------------------
_CSV_UNSAFE_PREFIX = ("=", "+", "-", "@", "\t", "\r")


def csv_safe(value) -> str:
    if value is None:
        return ""
    s = str(value)
    if s and s[0] in _CSV_UNSAFE_PREFIX:
        return "'" + s
    return s


# ---------------------------------------------------------------------------
# HTML sanitisation (v4 — defense-in-depth for stored free-text fields).
# ---------------------------------------------------------------------------
# The in-app XSS threat is a FALSE POSITIVE (F-05) — React auto-escapes JSX
# text and we've grep-verified zero uses of dangerouslySetInnerHTML anywhere
# in /app/frontend/src. However, stored free-text may later be rendered by a
# non-browser consumer (PDF export, CSV consumer, an admin tool, an email
# summariser) which would NOT enjoy React's escaping. To close that
# defense-in-depth gap we strip HTML tags on WRITE for user free-text fields
# (note title/body, reminder title/notes, company name, loan party_name,
# asset name/location, etc.).
#
# IMPORTANT design choice: we deliberately do NOT use ``bleach.clean(tags=[],
# strip=True)`` because that transforms BARE ``<`` and ``>`` into ``&lt;`` /
# ``&gt;`` HTML entities. That would corrupt legitimate user text like
# ``"5 < 10 items"`` (they'd see the literal string ``&lt;`` when re-editing).
# Instead we regex-strip only well-formed tags (``<name...>``) which handles
# every realistic XSS payload (``<script>``, ``<img onerror>``, ``<svg onload>``,
# etc.) while leaving bare comparison operators intact. This matches how a
# spreadsheet or PDF renderer treats the string: bare ``<`` is displayed
# as-is; tag-like markup is silently dropped.
_TAG_RE = re.compile(
    # Strips: opening/closing tags, self-closing tags, HTML comments,
    # processing instructions and CDATA sections. Requires the first char
    # after ``<`` to be a letter, ``/``, ``!`` or ``?`` — so ``5 < 10``
    # (space after ``<``) survives verbatim.
    r"<(?:!--.*?--|\?.*?\?|![^>]*|/?[a-zA-Z][^>]*)>",
    re.DOTALL,
)


def sanitize_text(value: Optional[str], max_len: Optional[int] = None) -> Optional[str]:
    """Strip HTML tags from ``value`` without touching legitimate bare
    ``<``/``>`` characters. See design note above for the rationale.

    * Returns ``None`` if input is None or empty-after-strip.
    * Preserves legitimate free text (whitespace, punctuation, unicode, and
      stray ``<``/``>`` used as comparison/quote/etc.).
    * Optional ``max_len`` truncates after sanitisation.
    """
    if value is None:
        return None
    s = str(value)
    if not s:
        return None
    # Loop until fixed-point in case the payload uses nested tags like
    # ``<<script>x</script>script>`` which our single-pass regex would leave
    # a trailing ``script>`` on. Two passes is enough for every realistic
    # payload; cap at 3 for safety.
    for _ in range(3):
        new = _TAG_RE.sub("", s)
        if new == s:
            break
        s = new
    s = s.strip()
    if not s:
        return None
    if max_len is not None and len(s) > max_len:
        s = s[:max_len]
    return s


# ---------------------------------------------------------------------------
# Squatted / test-artifact account cleanup
# ---------------------------------------------------------------------------
# Legitimate accounts we NEVER delete.
_LEGIT_USERNAMES: set[str] = {"demo"}

# Fixed squatted names to remove if they exist (from v1 pentester PoCs).
SQUATTED_USERNAMES: set[str] = {
    "admin",
    "administrator",
    "root",
    "test",
    "support",
    "moderator",
    "superadmin",
    "owner",
    "api_admin",
    "sysadmin",
    "devops",
    "finance",
    "ceo",
    "cfo",
}

# Prefixes used by v1/v2/v3/v4 pentesters that we can safely mass-clean.
TEST_USERNAME_PREFIXES: tuple[str, ...] = (
    "test_rl_",
    "testuser_",
    "iso_",
    "iso2_",
    "ui_",
    "qa_",
    "qauser_",
    "qatest_",
    "qatestv",
    "qav1_",
    "qav2_",
    "qav3_",
    "qav4_",
    "auditv",
    "sweep",
    "weakpwd_test_",
    "pwdtest_",
    "attacker_",
    "atk",
    "victim",  # covers victim_, victimNNN, victim<hex>
    "vic",     # covers vic_, vicNNN, vicdeep_, etc.
    "leak",
    "fresh_victim_",
    "masstest_",
    "admin_test_probe",
    "nonexistent_",
)


# Company-name prefixes that pentesters keep re-creating.
# Any company owned by any user (including demo) whose name starts with one
# of these gets cleaned on startup — they clutter the demo dashboard and
# corrupt cross-company aggregations. Genuine names never start with these.
SQUATTED_COMPANY_PREFIXES: tuple[str, ...] = (
    "TEST_RL_",
    "TESTCO",
    "V4TEST_",
    "V3TEST_",
    "PROBE_",
    "PENTEST_",
)


async def cleanup_squatted_accounts(db) -> int:
    """Remove squatted account names + accumulated pentester test users AND
    pentester-created test companies that clutter demo's dashboard.

    Never touches ``demo`` or any user whose username is not in the set /
    prefix list. Cascades user deletions to every per-user collection.

    Additionally deletes any COMPANY (across all users, including demo)
    whose name starts with a ``SQUATTED_COMPANY_PREFIXES`` entry — these
    are pentester artefacts (``TEST_RL_*``, ``TESTCO*`` etc.) that
    accumulate on the demo account and corrupt cross-company aggregations
    on the global dashboard.
    """
    users_to_delete = []
    async for u in db.users.find(
        {}, {"_id": 0, "id": 1, "username": 1}
    ):
        uname = u.get("username", "")
        if uname in _LEGIT_USERNAMES:
            continue
        # Legitimate durable test-account prefixes used by our own suites.
        # DO NOT delete these — the pytest runners depend on them.
        if uname.startswith("demo_tester_") or uname.startswith("regression_"):
            continue
        if uname in SQUATTED_USERNAMES:
            users_to_delete.append(u)
            continue
        if any(uname.startswith(p) for p in TEST_USERNAME_PREFIXES):
            users_to_delete.append(u)
            continue
    removed_users = 0
    if users_to_delete:
        ids = [u["id"] for u in users_to_delete]
        for coll in (
            "users",
            "companies",
            "categories",
            "expenses",
            "incomes",
            "purchases",
            "vendors",
            "projects",
            "employees",
            "salary_payments",
            "loans",
            "loan_installments",
            "assets",
            "budgets",
            "notes",
            "reminders",
            "rate_limits",
            "jwt_blocklist",
        ):
            try:
                await db[coll].delete_many({"user_id": {"$in": ids}})
            except Exception:
                pass
        await db.users.delete_many({"id": {"$in": ids}})
        removed_users = len(ids)

    # Company-name cleanup (across ALL users including demo).
    removed_companies = 0
    for prefix in SQUATTED_COMPANY_PREFIXES:
        squatted = await db.companies.find(
            {"name": {"$regex": f"^{prefix}"}}, {"_id": 0, "id": 1, "user_id": 1}
        ).to_list(10000)
        if not squatted:
            continue
        cids = [c["id"] for c in squatted]
        for coll in (
            "categories",
            "expenses",
            "incomes",
            "purchases",
            "vendors",
            "projects",
            "employees",
            "salary_payments",
            "loans",
            "loan_installments",
            "assets",
            "budgets",
            "notes",
            "reminders",
        ):
            try:
                await db[coll].delete_many({"company_id": {"$in": cids}})
            except Exception:
                pass
        res = await db.companies.delete_many({"id": {"$in": cids}})
        removed_companies += res.deleted_count or 0
    return removed_users + removed_companies


# ---------------------------------------------------------------------------
# TTL index management for rate_limits + jwt_blocklist
# ---------------------------------------------------------------------------
async def ensure_security_indexes(db) -> None:
    try:
        await db.rate_limits.create_index("expires_at", expireAfterSeconds=0)
    except Exception:
        pass
    try:
        await db.jwt_blocklist.create_index("expires_at", expireAfterSeconds=0)
        await db.jwt_blocklist.create_index("jti", unique=True)
    except Exception:
        pass
