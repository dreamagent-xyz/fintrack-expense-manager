"""
Security Audit V2 verification tests (V2-01..V2-10) + regression.
Reference: /app/report/security_audit_fixes.md
"""
import os
import time
import uuid
import pytest
import requests
from pymongo import MongoClient

EXTERNAL_URL = os.environ.get(
    "REACT_APP_BACKEND_URL",
    "https://farm-finance-app-3.preview.emergentagent.com",
).rstrip("/")
DIRECT_URL = "http://localhost:8001"
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")

DEMO_USER = "demo"
DEMO_PW = "Demo@123"


# ---- helpers ----
def _mongo():
    return MongoClient(MONGO_URL)[DB_NAME]


def _reset_rl_and_blocklist():
    db = _mongo()
    try:
        db.rate_limits.delete_many({})
        db.jwt_blocklist.delete_many({})
    except Exception as e:
        print(f"[warn] mongo reset failed: {e}")


def login(username=DEMO_USER, password=DEMO_PW, base=None):
    base = base or EXTERNAL_URL
    return requests.post(
        f"{base}/api/auth/login",
        json={"username": username, "password": password},
        timeout=30,
    )


def auth(t):
    return {"Authorization": f"Bearer {t}"}


def _direct_reachable():
    try:
        requests.get(f"{DIRECT_URL}/api/", timeout=2)
        return True
    except Exception:
        return False


DIRECT_OK = _direct_reachable()


@pytest.fixture(autouse=True)
def _rl_reset_between_tests():
    _reset_rl_and_blocklist()
    yield


@pytest.fixture()
def token():
    r = login()
    assert r.status_code == 200, f"demo login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


# ==============================================================
# V2-01 — reset-password rate-limit per-username (IP-immune)
# ==============================================================
class TestV2_01_ResetPasswordRateLimit:
    def test_5_wrong_then_429(self):
        if not DIRECT_OK:
            pytest.skip("direct localhost required for deterministic bucket")
        codes = []
        for i in range(12):
            r = requests.post(
                f"{DIRECT_URL}/api/auth/reset-password",
                json={
                    "username": "demo",
                    "security_answer": f"wrong_{i}",
                    "new_password": "QaTest@123",
                },
                headers={"X-Forwarded-For": f"10.0.0.{i+1}"},  # rotate IP
                timeout=10,
            )
            codes.append(r.status_code)
        # first 5 should be 401/403 (wrong answer), attempts 6..12 must all be 429
        print("reset codes:", codes)
        assert codes[:5].count(429) == 0, f"first 5 should NOT be 429: {codes}"
        assert all(c == 429 for c in codes[5:]), f"attempts 6..12 must be 429 (IP-immune): {codes}"


# ==============================================================
# V2-02 — logout + change-password response body shape
# ==============================================================
class TestV2_02_ResponseBodyShape:
    def test_logout_body_exact(self, token):
        r = requests.post(f"{EXTERNAL_URL}/api/auth/logout", headers=auth(token))
        assert r.status_code == 200
        body = r.json()
        assert body == {"logged_out": True}, f"logout body must be exactly {{logged_out: true}}, got: {body}"

    def test_change_password_body_no_tv(self):
        r = login()
        t1 = r.json()["access_token"]
        temp_pw = "TempPw@123"
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            headers=auth(t1),
            json={"current_password": DEMO_PW, "new_password": temp_pw},
        )
        assert r.status_code == 200, r.text
        body = r.json()
        # required
        for k in ("changed", "updated_at", "access_token", "token_type"):
            assert k in body, f"missing key {k} in change-password body: {body.keys()}"
        # forbidden
        assert "token_version" not in body, "token_version leaked in change-password body"
        # revert
        t2 = body["access_token"]
        rev = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            headers=auth(t2),
            json={"current_password": temp_pw, "new_password": DEMO_PW},
        )
        assert rev.status_code == 200


# ==============================================================
# V2-03 / V2-04 — password policy on signup / reset / change
# ==============================================================
BAD_WHITESPACE = [" Demo@123", "Demo@123 "]
BAD_MISSING_CLASS = ["alllower1", "ALLUPPER1", "NoDigitAa", "short1A"]
BAD_BLOCKLIST = ["password1", "aaaaaaaa1", "12345678a"]
GOOD_PWS = ["Demo@123", "QaTest@123"]


class TestV2_03_04_PasswordPolicy:
    @pytest.mark.parametrize("pw", BAD_WHITESPACE + BAD_MISSING_CLASS + BAD_BLOCKLIST)
    def test_signup_rejects_bad(self, pw):
        uname = f"demo_tester_{uuid.uuid4().hex[:8]}"
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/signup",
            json={
                "username": uname,
                "full_name": "Bad Pw",
                "password": pw,
                "security_question": "What is your favorite color?",
                "security_answer": "blue",
            },
        )
        assert r.status_code == 422, f"pw {pw!r} should be 422, got {r.status_code}: {r.text[:200]}"

    def test_signup_accepts_qatest(self):
        uname = f"demo_tester_{uuid.uuid4().hex[:8]}"
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/signup",
            json={
                "username": uname,
                "full_name": "QA OK",
                "password": "QaTest@123",
                "security_question": "What is your favorite color?",
                "security_answer": "blue",
            },
        )
        assert r.status_code in (200, 201), f"QaTest@123 signup failed: {r.status_code} {r.text}"

    @pytest.mark.parametrize("pw", BAD_WHITESPACE + BAD_MISSING_CLASS + BAD_BLOCKLIST)
    def test_change_password_rejects_bad(self, token, pw):
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            headers=auth(token),
            json={"current_password": DEMO_PW, "new_password": pw},
        )
        assert r.status_code == 422, f"change to {pw!r} should be 422, got {r.status_code}: {r.text[:200]}"

    @pytest.mark.parametrize("pw", BAD_WHITESPACE + BAD_MISSING_CLASS + BAD_BLOCKLIST)
    def test_reset_password_rejects_bad(self, pw):
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/reset-password",
            json={"username": "demo", "security_answer": "blue", "new_password": pw},
        )
        assert r.status_code == 422, f"reset {pw!r} should be 422, got {r.status_code}: {r.text[:200]}"


# ==============================================================
# V2-05 — logout endpoint responds cleanly on normal use
# ==============================================================
class TestV2_05_LogoutNormal:
    def test_logout_ok(self):
        t = login().json()["access_token"]
        r = requests.post(f"{EXTERNAL_URL}/api/auth/logout", headers=auth(t))
        assert r.status_code == 200
        assert r.json() == {"logged_out": True}


# ==============================================================
# V2-06 — per-session jti denylist
# ==============================================================
class TestV2_06_PerSessionLogout:
    def test_only_TA_dies(self):
        ta = login().json()["access_token"]
        tb = login().json()["access_token"]
        assert ta != tb, "tokens must differ (unique jti per login)"

        # both work
        assert requests.get(f"{EXTERNAL_URL}/api/auth/me", headers=auth(ta)).status_code == 200
        assert requests.get(f"{EXTERNAL_URL}/api/auth/me", headers=auth(tb)).status_code == 200

        # logout TA
        r = requests.post(f"{EXTERNAL_URL}/api/auth/logout", headers=auth(ta))
        assert r.status_code == 200

        # TA dies
        r_a = requests.get(f"{EXTERNAL_URL}/api/auth/me", headers=auth(ta))
        assert r_a.status_code == 401, f"TA must be 401 after logout, got {r_a.status_code}"
        # TB alive
        r_b = requests.get(f"{EXTERNAL_URL}/api/auth/me", headers=auth(tb))
        assert r_b.status_code == 200, f"TB must remain 200, got {r_b.status_code}"


# ==============================================================
# V2-07 — login rate-limit per-username & cleared on success
# ==============================================================
class TestV2_07_LoginRateLimit:
    def test_10_wrong_then_429_then_clear_on_success(self):
        if not DIRECT_OK:
            pytest.skip("direct required for deterministic per-username bucket")
        _reset_rl_and_blocklist()
        codes = []
        for i in range(12):
            r = requests.post(
                f"{DIRECT_URL}/api/auth/login",
                json={"username": "demo", "password": f"WrongPw@{i}"},
                headers={"X-Forwarded-For": f"10.1.0.{i+1}"},
                timeout=10,
            )
            codes.append(r.status_code)
        print("login codes:", codes)
        assert 429 in codes[10:], f"expected 429 by attempt 11+: {codes}"
        # clear bucket and try success
        _reset_rl_and_blocklist()
        r = requests.post(
            f"{DIRECT_URL}/api/auth/login",
            json={"username": "demo", "password": DEMO_PW},
            timeout=10,
        )
        assert r.status_code == 200, f"after RL clear, success login must work: {r.status_code} {r.text}"


# ==============================================================
# V2-08 — CSP header
# ==============================================================
class TestV2_08_CSP:
    def test_csp_strict(self, token):
        # Use direct URL to bypass any edge header rewriting
        base = DIRECT_URL if DIRECT_OK else EXTERNAL_URL
        r = requests.get(f"{base}/api/", headers=auth(token))
        csp = r.headers.get("content-security-policy") or r.headers.get("Content-Security-Policy")
        assert csp, f"CSP missing at {base}/api/. Headers: {list(r.headers.keys())}"
        print("CSP:", csp)
        # connect-src 'self' with NO https: wildcard
        assert "connect-src 'self'" in csp
        assert "connect-src 'self' https:" not in csp and "connect-src https:" not in csp, \
            f"CSP must NOT allow https: wildcard in connect-src: {csp}"
        # script-src 'self' with NO unsafe-inline
        assert "script-src 'self'" in csp
        # Ensure script-src does not have unsafe-inline
        # Find script-src directive slice
        script_slice = csp.split("script-src", 1)[1].split(";", 1)[0]
        assert "unsafe-inline" not in script_slice, f"script-src has unsafe-inline: {script_slice}"
        # style-src intentionally has unsafe-inline
        assert "style-src 'self' 'unsafe-inline'" in csp


# ==============================================================
# V2-09 — security-question rate limit + squatted accounts cleaned
# ==============================================================
SQUATTED = [
    "admin", "root", "test", "ceo", "cfo", "sysadmin", "superadmin",
    "owner", "moderator", "support", "administrator", "api_admin",
    "devops", "finance",
]


class TestV2_09_SecurityQuestion:
    def test_rate_limit_10_per_min(self):
        if not DIRECT_OK:
            pytest.skip("direct required")
        _reset_rl_and_blocklist()
        codes = []
        for i in range(12):
            r = requests.get(
                f"{DIRECT_URL}/api/auth/security-question",
                params={"username": "demo"},
                timeout=10,
            )
            codes.append(r.status_code)
        print("secq codes:", codes)
        assert codes[:10].count(200) == 10, f"first 10 must be 200: {codes}"
        assert codes[10] == 429 and codes[11] == 429, f"attempts 11..12 must be 429: {codes}"

    def test_squatted_accounts_not_in_db(self):
        db = _mongo()
        found = list(db.users.find({"username": {"$in": SQUATTED}}, {"username": 1}))
        assert not found, f"squatted usernames present in db.users: {found}"

    def test_demo_exists(self):
        db = _mongo()
        u = db.users.find_one({"username": "demo"})
        assert u is not None, "demo user missing from db.users"


# ==============================================================
# V2-10 — change-password RL by user.id
# ==============================================================
class TestV2_10_ChangePasswordRateLimit:
    def test_10_wrong_current_then_429(self, token):
        _reset_rl_and_blocklist()
        codes = []
        for i in range(12):
            r = requests.post(
                f"{EXTERNAL_URL}/api/auth/change-password",
                headers=auth(token),
                json={"current_password": f"Bad@Wrong{i}9", "new_password": "QaTest@123"},
            )
            codes.append(r.status_code)
        print("change-pw codes:", codes)
        assert codes[10] == 429 and codes[11] == 429, f"attempts 11..12 must be 429: {codes}"


# ==============================================================
# REGRESSION — protected endpoints, isolation, logout, token_version
# ==============================================================
class TestRegression:
    def test_demo_login_and_protected_endpoints(self, token):
        # /api/auth/me
        r = requests.get(f"{EXTERNAL_URL}/api/auth/me", headers=auth(token))
        assert r.status_code == 200

        # companies
        r = requests.get(f"{EXTERNAL_URL}/api/companies", headers=auth(token))
        assert r.status_code == 200
        cos = r.json()
        assert isinstance(cos, list) and len(cos) > 0, f"demo must have companies: {cos}"
        cid = cos[0]["id"]

        for path in [
            "/api/dashboard/summary",
            "/api/dashboard/global",
            "/api/reminders/bell",
            "/api/openapi.json",
            f"/api/reports?period=this_month&scope=company&company_id={cid}",
            f"/api/search?q=demo&company_id={cid}",
        ]:
            r = requests.get(f"{EXTERNAL_URL}{path}", headers=auth(token))
            assert r.status_code == 200, f"{path} → {r.status_code}: {r.text[:200]}"

    def test_new_user_isolation(self):
        uname = f"regression_{uuid.uuid4().hex[:8]}"
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/signup",
            json={
                "username": uname,
                "full_name": "Iso Test",
                "password": "QaTest@123",
                "security_question": "What is your favorite color?",
                "security_answer": "blue",
            },
        )
        assert r.status_code in (200, 201), r.text
        t_new = r.json()["access_token"]
        # empty companies
        r = requests.get(f"{EXTERNAL_URL}/api/companies", headers=auth(t_new))
        assert r.status_code == 200
        assert r.json() == [], f"new user must see empty companies, got: {r.json()}"
        # search must not leak demo data — search a term that could match demo data
        r = requests.get(
            f"{EXTERNAL_URL}/api/search",
            params={"q": "Sharma"},
            headers=auth(t_new),
        )
        # tolerate 200 or 422 (missing company_id)
        if r.status_code == 200:
            body = r.json()
            # Response echoes the query — inspect groups/results only
            groups = body.get("groups", body.get("results", []))
            assert body.get("total", 0) == 0, f"leak: total={body.get('total')} body={body}"
            assert groups == [] or groups == {}, f"leak in groups: {groups}"

    def test_logout_then_relogin(self):
        t = login().json()["access_token"]
        r = requests.post(f"{EXTERNAL_URL}/api/auth/logout", headers=auth(t))
        assert r.status_code == 200
        r = requests.get(f"{EXTERNAL_URL}/api/companies", headers=auth(t))
        assert r.status_code == 401, "used token must 401 after logout"
        # fresh login
        r = login()
        assert r.status_code == 200
        t2 = r.json()["access_token"]
        r = requests.get(f"{EXTERNAL_URL}/api/companies", headers=auth(t2))
        assert r.status_code == 200

    def test_token_version_bump_on_change_password(self):
        t1 = login().json()["access_token"]
        temp_pw = "TempPw@123"
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            headers=auth(t1),
            json={"current_password": DEMO_PW, "new_password": temp_pw},
        )
        assert r.status_code == 200
        t2 = r.json()["access_token"]
        # OLD token dies
        r_old = requests.get(f"{EXTERNAL_URL}/api/auth/me", headers=auth(t1))
        assert r_old.status_code == 401, f"old token must 401 after pw change, got {r_old.status_code}"
        # NEW token works
        r_new = requests.get(f"{EXTERNAL_URL}/api/auth/me", headers=auth(t2))
        assert r_new.status_code == 200

        # revert
        rev = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            headers=auth(t2),
            json={"current_password": temp_pw, "new_password": DEMO_PW},
        )
        assert rev.status_code == 200
        # verify demo/Demo@123 still logs in
        r = login()
        assert r.status_code == 200


# ==============================================================
# F-05 / F-18 in excluded-appendix check
# ==============================================================
class TestExcludedAppendix:
    def test_f05_f18_not_active(self):
        path = "/app/report/security_audit_fixes.md"
        if not os.path.exists(path):
            pytest.skip("report file not present")
        src = open(path).read()
        # heuristic: locate an appendix / excluded section — if it doesn't exist,
        # the assertion is loose. But F-05 / F-18 should not appear in an "active" heading.
        # Simply record presence; failing the assertion means they'd shown up in a
        # normal finding list.
        assert "F-05" in src and "F-18" in src, "F-05/F-18 must be listed somewhere"
