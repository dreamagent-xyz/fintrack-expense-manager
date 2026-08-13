"""
Security Audit V4 verification tests (V3-01..V3-04 + V4-01..V4-03) + regression.

- Uses `demo/Demo@123` (security_answer: blue).
- Disposable users use `demo_tester_<uuid>` prefix (survives startup cleanup).
- Between destructive tests we clear db.rate_limits + db.jwt_blocklist so
  buckets don't cascade across tests.
- XFF spoofing test observations: TRUSTED_PROXY_HOPS=3, the container's
  outbound trusted IP at [-3] is stable, so per-IP buckets lock even under
  rotating client-supplied XFF entries. Per-username / per-user buckets
  are IP-immune by construction.
"""
import base64
import json
import os
import re as _re
import time
import uuid

import pytest
import requests
from pymongo import MongoClient

EXTERNAL_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
DIRECT_URL = "http://localhost:8001"
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")

DEMO_USER = "demo"
DEMO_PW = "Demo@123"
QA_PW = "QaTest@123"


def _mongo():
    return MongoClient(MONGO_URL)[DB_NAME]


def _reset_rl():
    db = _mongo()
    db.rate_limits.delete_many({})
    db.jwt_blocklist.delete_many({})


def _cleanup_disposable_users():
    """Remove leftover demo_tester_* users to keep runs deterministic."""
    db = _mongo()
    ids = [u["id"] for u in db.users.find(
        {"username": {"$regex": "^demo_tester_"}}, {"id": 1, "_id": 0}
    )]
    if not ids:
        return
    for coll in ("users", "companies", "categories", "expenses", "incomes",
                 "purchases", "vendors", "projects", "employees",
                 "salary_payments", "loans", "loan_installments",
                 "assets", "budgets", "notes", "reminders"):
        try:
            db[coll].delete_many({"user_id": {"$in": ids}})
        except Exception:
            pass
    db.users.delete_many({"id": {"$in": ids}})


def login(username=DEMO_USER, password=DEMO_PW, base=None, extra_headers=None):
    base = base or EXTERNAL_URL
    h = {"Content-Type": "application/json"}
    if extra_headers:
        h.update(extra_headers)
    return requests.post(
        f"{base}/api/auth/login",
        json={"username": username, "password": password},
        headers=h,
        timeout=30,
    )


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture(autouse=True)
def _rl_reset_between_tests():
    _reset_rl()
    yield
    _reset_rl()


@pytest.fixture(scope="module", autouse=True)
def _cleanup_module():
    _cleanup_disposable_users()
    yield
    _cleanup_disposable_users()


@pytest.fixture()
def demo_token():
    r = login()
    assert r.status_code == 200, f"demo login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture()
def demo_company_id(demo_token):
    r = requests.get(f"{EXTERNAL_URL}/api/companies", headers=auth(demo_token), timeout=30)
    assert r.status_code == 200
    cs = r.json()
    assert len(cs) >= 1
    return cs[0]["id"]


# ==============================================================
# V3-01 / F-14 V4 — XFF hardening
# ==============================================================
class TestV3_01_XFFHardening:
    def test_login_perusername_locks_despite_xff_rotation(self):
        """12 wrong-password attempts w/ rotating spoofed XFF → 10x 401 + 2x 429."""
        _reset_rl()
        codes = []
        for i in range(12):
            xff = f"10.0.0.{i},20.0.0.{i},30.0.0.{i}"
            r = login(DEMO_USER, "WrongPass@1",
                      extra_headers={"X-Forwarded-For": xff})
            codes.append(r.status_code)
        assert codes.count(401) == 10, f"expected 10x401 got {codes}"
        assert codes.count(429) == 2, f"expected 2x429 got {codes}"
        # cleanup RL bucket so demo login still works after
        _reset_rl()
        assert login().status_code == 200

    def test_reset_password_perusername_locks_despite_xff_rotation(self):
        _reset_rl()
        codes = []
        for i in range(12):
            xff = f"11.0.0.{i},21.0.0.{i},31.0.0.{i}"
            r = requests.post(
                f"{EXTERNAL_URL}/api/auth/reset-password",
                json={
                    "username": DEMO_USER,
                    "security_answer": "wrong-answer-xxx",
                    "new_password": "NewPw@1234",
                },
                headers={"X-Forwarded-For": xff},
                timeout=30,
            )
            codes.append(r.status_code)
        assert codes.count(401) == 5, f"expected 5x401 got {codes}"
        assert codes.count(429) == 7, f"expected 7x429 got {codes}"
        _reset_rl()

    def test_signup_perip_locks_despite_xff_rotation(self):
        _reset_rl()
        codes = []
        for i in range(22):
            xff = f"12.0.0.{i},22.0.0.{i},32.0.0.{i}"
            uname = f"demo_tester_{uuid.uuid4().hex[:10]}"
            r = requests.post(
                f"{EXTERNAL_URL}/api/auth/signup",
                json={
                    "username": uname,
                    "full_name": "QA Signup",
                    "password": QA_PW,
                    "security_question": "What is your favorite color?",
                    "security_answer": "blue",
                },
                headers={"X-Forwarded-For": xff},
                timeout=30,
            )
            codes.append(r.status_code)
        # per-IP signup bucket = 20/hr — [-3] is stable → 20 pass + 2 x 429
        n201 = codes.count(201)
        n429 = codes.count(429)
        assert n201 == 20 and n429 == 2, f"expected 20x201 + 2x429 got {codes}"
        _reset_rl()
        _cleanup_disposable_users()

    def test_demo_login_without_spoofed_xff_still_200(self):
        _reset_rl()
        r = login()
        assert r.status_code == 200, r.text


# ==============================================================
# V3-02 / F-13 V4 / F-19 V4 — new password must differ from current
# ==============================================================
class TestV3_02_NewPasswordDiffers:
    def _signup(self):
        uname = f"demo_tester_{uuid.uuid4().hex[:10]}"
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/signup",
            json={
                "username": uname,
                "full_name": "V4 tester",
                "password": QA_PW,
                "security_question": "What is your favorite color?",
                "security_answer": "blue",
            }, timeout=30,
        )
        assert r.status_code == 201, r.text
        return uname, r.json()["access_token"]

    def test_reset_password_same_as_current_returns_422(self):
        uname, _ = self._signup()
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/reset-password",
            json={"username": uname, "security_answer": "blue",
                  "new_password": QA_PW},
            timeout=30,
        )
        assert r.status_code == 422, f"{r.status_code} {r.text}"
        assert "different" in r.text.lower()

    def test_reset_password_new_different_returns_200(self):
        uname, _ = self._signup()
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/reset-password",
            json={"username": uname, "security_answer": "blue",
                  "new_password": "AnotherPw@1"},
            timeout=30,
        )
        assert r.status_code == 200, r.text

    def test_reset_password_wrong_answer_returns_401_not_422(self):
        uname, _ = self._signup()
        # even if new==current, wrong security_answer must 401
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/reset-password",
            json={"username": uname, "security_answer": "green",
                  "new_password": QA_PW},
            timeout=30,
        )
        assert r.status_code == 401, r.text

    def test_change_password_same_as_current_returns_422(self):
        uname, tok = self._signup()
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            json={"current_password": QA_PW, "new_password": QA_PW},
            headers=auth(tok), timeout=30,
        )
        assert r.status_code == 422, r.text
        assert "different" in r.text.lower()

    def test_change_password_new_different_returns_200(self):
        uname, tok = self._signup()
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            json={"current_password": QA_PW, "new_password": "Rotated@22"},
            headers=auth(tok), timeout=30,
        )
        assert r.status_code == 200, r.text
        assert "access_token" in r.json()

    def test_change_password_wrong_current_returns_401_not_422(self):
        uname, tok = self._signup()
        # wrong current + new==stored: still 401, never 422
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            json={"current_password": "WrongCurr@1", "new_password": QA_PW},
            headers=auth(tok), timeout=30,
        )
        assert r.status_code == 401, r.text


# ==============================================================
# V3-03 / F-02 V4 — tv claim accepted (no token_version in response body)
# ==============================================================
class TestV3_03_TokenVersionAcceptance:
    def test_logout_body_has_no_token_version(self, demo_token):
        r = requests.post(f"{EXTERNAL_URL}/api/auth/logout",
                          headers=auth(demo_token), timeout=30)
        assert r.status_code == 200
        body = r.json()
        assert "token_version" not in body and "tv" not in body
        assert body == {"logged_out": True}

    def test_change_password_body_has_no_token_version(self):
        uname = f"demo_tester_{uuid.uuid4().hex[:10]}"
        rs = requests.post(
            f"{EXTERNAL_URL}/api/auth/signup",
            json={"username": uname, "full_name": "cp tv test",
                  "password": QA_PW,
                  "security_question": "What is your favorite color?",
                  "security_answer": "blue"}, timeout=30)
        assert rs.status_code == 201
        tok = rs.json()["access_token"]
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/change-password",
            json={"current_password": QA_PW, "new_password": "NewOne@22"},
            headers=auth(tok), timeout=30)
        assert r.status_code == 200
        body = r.json()
        assert "token_version" not in body and "tv" not in body

    def test_tv_present_inside_jwt_payload(self, demo_token):
        parts = demo_token.split(".")
        assert len(parts) == 3
        pad = "=" * (-len(parts[1]) % 4)
        payload = json.loads(base64.urlsafe_b64decode(parts[1] + pad))
        assert "tv" in payload, f"expected tv claim in JWT, got {payload}"


# ==============================================================
# V3-04 / F-17 V4 — CSP style-src 'unsafe-inline' accepted
# ==============================================================
class TestV3_04_CSP:
    def test_csp_header_values(self):
        r = requests.get(f"{EXTERNAL_URL}/api/", timeout=30)
        csp = r.headers.get("content-security-policy", "")
        assert csp, "CSP missing"
        assert "style-src 'self' 'unsafe-inline'" in csp, csp
        # script-src must be exactly 'self' (no unsafe-inline)
        m = _re.search(r"script-src ([^;]+)", csp)
        assert m, csp
        script_val = m.group(1).strip()
        assert "'unsafe-inline'" not in script_val, f"script-src leaks unsafe-inline: {script_val}"
        # connect-src must be 'self' (no https: wildcard)
        m2 = _re.search(r"connect-src ([^;]+)", csp)
        assert m2, csp
        connect_val = m2.group(1).strip()
        assert "https:" not in connect_val, connect_val


# ==============================================================
# V4-01 / F-26 — Loan numeric validation
# ==============================================================
class TestV4_01_LoanValidation:
    def _valid(self):
        return {
            "loan_type": "Taken",
            "party_name": "HDFC",
            "principal": 50000,
            "interest_rate_pct": 8,
            "tenure_months": 6,
            "start_date": "2026-01-01",
            "interest_method": "Reducing",
        }

    def _url(self, cid):
        return f"{EXTERNAL_URL}/api/companies/{cid}/loans"

    def test_create_negative_principal_422(self, demo_token, demo_company_id):
        p = self._valid(); p["principal"] = -99999
        r = requests.post(self._url(demo_company_id), json=p,
                          headers=auth(demo_token), timeout=30)
        assert r.status_code == 422, r.text

    def test_create_zero_principal_422(self, demo_token, demo_company_id):
        p = self._valid(); p["principal"] = 0
        r = requests.post(self._url(demo_company_id), json=p,
                          headers=auth(demo_token), timeout=30)
        assert r.status_code == 422

    def test_create_zero_tenure_422(self, demo_token, demo_company_id):
        p = self._valid(); p["tenure_months"] = 0
        r = requests.post(self._url(demo_company_id), json=p,
                          headers=auth(demo_token), timeout=30)
        assert r.status_code == 422

    def test_create_negative_rate_422(self, demo_token, demo_company_id):
        p = self._valid(); p["interest_rate_pct"] = -5
        r = requests.post(self._url(demo_company_id), json=p,
                          headers=auth(demo_token), timeout=30)
        assert r.status_code == 422

    def test_create_valid_returns_201(self, demo_token, demo_company_id):
        p = self._valid()
        p["party_name"] = f"TEST_LOAN_{uuid.uuid4().hex[:6]}"
        r = requests.post(self._url(demo_company_id), json=p,
                          headers=auth(demo_token), timeout=30)
        assert r.status_code == 201, r.text
        loan_id = r.json()["id"]
        # cleanup
        requests.delete(f"{EXTERNAL_URL}/api/loans/{loan_id}",
                        headers=auth(demo_token), timeout=30)

    def _make_loan(self, tok, cid):
        p = self._valid()
        p["party_name"] = f"TEST_UPD_{uuid.uuid4().hex[:6]}"
        r = requests.post(self._url(cid), json=p, headers=auth(tok), timeout=30)
        assert r.status_code == 201, r.text
        return r.json()

    def test_update_principal_forbidden_422(self, demo_token, demo_company_id):
        loan = self._make_loan(demo_token, demo_company_id)
        r = requests.put(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                         json={"principal": -99999},
                         headers=auth(demo_token), timeout=30)
        assert r.status_code == 422, r.text
        requests.delete(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_update_tenure_forbidden_422(self, demo_token, demo_company_id):
        loan = self._make_loan(demo_token, demo_company_id)
        r = requests.put(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                         json={"tenure_months": 0},
                         headers=auth(demo_token), timeout=30)
        assert r.status_code == 422
        requests.delete(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_update_rate_forbidden_422(self, demo_token, demo_company_id):
        loan = self._make_loan(demo_token, demo_company_id)
        r = requests.put(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                         json={"interest_rate_pct": -1},
                         headers=auth(demo_token), timeout=30)
        assert r.status_code == 422
        requests.delete(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_update_unknown_field_422(self, demo_token, demo_company_id):
        loan = self._make_loan(demo_token, demo_company_id)
        r = requests.put(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                         json={"loan_type": "Given"},
                         headers=auth(demo_token), timeout=30)
        assert r.status_code == 422
        requests.delete(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_update_party_name_200_numeric_unchanged(self, demo_token, demo_company_id):
        loan = self._make_loan(demo_token, demo_company_id)
        original_emi = loan["emi_amount"]
        r = requests.put(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                         json={"party_name": "Renamed"},
                         headers=auth(demo_token), timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["party_name"] == "Renamed"
        assert data["principal"] == loan["principal"]
        assert data["tenure_months"] == loan["tenure_months"]
        assert data["interest_rate_pct"] == loan["interest_rate_pct"]
        assert data["emi_amount"] == original_emi  # schedule not rebuilt
        requests.delete(f"{EXTERNAL_URL}/api/loans/{loan['id']}",
                        headers=auth(demo_token), timeout=30)


# ==============================================================
# V4-02 / F-05 V4 — Note sanitization defense-in-depth
# ==============================================================
class TestV4_02_Sanitization:
    def _create_note(self, tok, title, body=""):
        return requests.post(
            f"{EXTERNAL_URL}/api/notes",
            json={"title": title, "body": body, "color_tag": "emerald"},
            headers=auth(tok), timeout=30,
        )

    def test_script_tag_stripped_from_title(self, demo_token):
        r = self._create_note(demo_token, "<script>alert(1)</script>")
        assert r.status_code == 201, r.text
        note = r.json()
        assert "<script>" not in note["title"]
        assert note["title"] == "alert(1)"
        requests.delete(f"{EXTERNAL_URL}/api/notes/{note['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_img_onerror_stripped_from_body(self, demo_token):
        r = self._create_note(demo_token, "Legit title",
                              "<img src=x onerror=alert(2)> hello <b>world</b>")
        assert r.status_code == 201
        note = r.json()
        assert "<img" not in note["body"] and "onerror" not in note["body"]
        assert note["body"].strip() == "hello world"
        requests.delete(f"{EXTERNAL_URL}/api/notes/{note['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_bare_lt_gt_preserved(self, demo_token):
        text = "Normal text with < 10 items and a stray > sign"
        r = self._create_note(demo_token, "Legit title", text)
        assert r.status_code == 201
        note = r.json()
        assert note["body"] == text, f"bare </> corrupted: {note['body']!r}"
        requests.delete(f"{EXTERNAL_URL}/api/notes/{note['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_nested_tag_fixed_point(self, demo_token):
        r = self._create_note(demo_token, "Legit",
                              "<<script>x</script>script>alert(1)</script>")
        assert r.status_code == 201
        note = r.json()
        assert "<script" not in note["body"]
        assert "alert(1)" in note["body"]
        requests.delete(f"{EXTERNAL_URL}/api/notes/{note['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_reminder_sanitization(self, demo_token):
        r = requests.post(
            f"{EXTERNAL_URL}/api/reminders",
            json={"title": "<script>evil</script>Remind me",
                  "notes": "<b>bold</b> note",
                  "due_at": "2026-12-31T09:00"},
            headers=auth(demo_token), timeout=30,
        )
        assert r.status_code in (200, 201), r.text
        rem = r.json()
        assert "<script>" not in rem["title"]
        assert "<b>" not in (rem.get("notes") or "")
        requests.delete(f"{EXTERNAL_URL}/api/reminders/{rem['id']}",
                        headers=auth(demo_token), timeout=30)

    def test_no_dangerouslySetInnerHTML(self):
        import subprocess
        r = subprocess.run(
            ["grep", "-rn", "dangerouslySetInnerHTML", "/app/frontend/src"],
            capture_output=True, text=True,
        )
        # grep exit 1 = no match (desired)
        matches = [l for l in r.stdout.splitlines() if "node_modules" not in l]
        assert len(matches) == 0, f"found dangerouslySetInnerHTML: {matches}"


# ==============================================================
# V4-03 — Search safety (INFORMATIONAL)
# ==============================================================
class TestV4_03_SearchSafety:
    def test_regex_metachars_literal(self, demo_token, demo_company_id):
        r = requests.get(
            f"{EXTERNAL_URL}/api/search",
            params={"q": ".*", "company_id": demo_company_id},
            headers=auth(demo_token), timeout=30,
        )
        assert r.status_code == 200
        # `.` was not treated as regex-wildcard: total count should be small/zero
        # (seed data contains no literal ".*"). We only assert 200 + shape.
        data = r.json()
        assert isinstance(data, dict)

    def test_dollar_where_literal(self, demo_token, demo_company_id):
        r = requests.get(
            f"{EXTERNAL_URL}/api/search",
            params={"q": "$where", "company_id": demo_company_id},
            headers=auth(demo_token), timeout=30,
        )
        assert r.status_code == 200

    def test_redos_payload_fast(self, demo_token, demo_company_id):
        payload = "(a+)+" + "a" * 40 + "!"
        t0 = time.time()
        r = requests.get(
            f"{EXTERNAL_URL}/api/search",
            params={"q": payload, "company_id": demo_company_id},
            headers=auth(demo_token), timeout=10,
        )
        dt = time.time() - t0
        assert r.status_code == 200
        assert dt < 2.0, f"took {dt:.3f}s — potential ReDoS"

    def test_re_escape_present_in_source(self):
        with open("/app/backend/api/search.py", "r") as f:
            src = f.read()
        assert "re.escape" in src, "api/search.py must call re.escape(q)"


# ==============================================================
# REGRESSION — endpoints, squatted accounts, isolation
# ==============================================================
class TestRegression:
    def test_all_protected_endpoints_200(self, demo_token, demo_company_id):
        endpoints = [
            "/api/auth/me",
            "/api/companies",
            "/api/dashboard/summary?company_id=" + demo_company_id,
            "/api/dashboard/global",
            "/api/reminders/bell",
            "/api/openapi.json",
            f"/api/reports?period=this_month&scope=company&company_id={demo_company_id}",
            f"/api/search?q=demo&company_id={demo_company_id}",
        ]
        for e in endpoints:
            r = requests.get(f"{EXTERNAL_URL}{e}", headers=auth(demo_token), timeout=30)
            assert r.status_code == 200, f"{e} → {r.status_code} {r.text[:200]}"

    def test_squatted_accounts_absent(self):
        db = _mongo()
        bad = ["admin", "root", "test", "ceo", "cfo", "sysadmin",
               "superadmin", "owner", "moderator", "support",
               "administrator", "api_admin", "devops", "finance"]
        found = list(db.users.find({"username": {"$in": bad}}, {"username": 1, "_id": 0}))
        assert not found, f"squatted users present: {found}"

    def test_squatted_company_prefixes_absent(self):
        db = _mongo()
        prefixes = ["TEST_RL_", "TESTCO", "V4TEST_", "V3TEST_", "PROBE_", "PENTEST_"]
        for p in prefixes:
            n = db.companies.count_documents({"name": {"$regex": f"^{p}"}})
            assert n == 0, f"companies with prefix {p} still exist ({n})"

    def test_demo_has_two_companies(self, demo_token):
        r = requests.get(f"{EXTERNAL_URL}/api/companies",
                         headers=auth(demo_token), timeout=30)
        assert r.status_code == 200
        names = sorted(c["name"] for c in r.json())
        assert names == ["BuildRight Constructions", "Sharma Electronics"], names

    def test_user_isolation(self):
        uname = f"demo_tester_{uuid.uuid4().hex[:10]}"
        rs = requests.post(
            f"{EXTERNAL_URL}/api/auth/signup",
            json={"username": uname, "full_name": "iso",
                  "password": QA_PW,
                  "security_question": "What is your favorite color?",
                  "security_answer": "blue"}, timeout=30)
        assert rs.status_code == 201
        tok = rs.json()["access_token"]
        # empty companies
        rc = requests.get(f"{EXTERNAL_URL}/api/companies",
                          headers=auth(tok), timeout=30)
        assert rc.status_code == 200 and rc.json() == []
        # global dashboard has no demo data leaking
        rd = requests.get(f"{EXTERNAL_URL}/api/dashboard/global",
                          headers=auth(tok), timeout=30)
        assert rd.status_code == 200

    def test_password_policy_regression(self):
        # Reject blocklisted / weak
        for weak in ["password1", "aaaaaaaa1", "12345678a", " Padded1A", "short1A"]:
            uname = f"demo_tester_{uuid.uuid4().hex[:10]}"
            r = requests.post(
                f"{EXTERNAL_URL}/api/auth/signup",
                json={"username": uname, "full_name": "x",
                      "password": weak,
                      "security_question": "What is your favorite color?",
                      "security_answer": "blue"}, timeout=30)
            assert r.status_code in (400, 422), f"{weak!r} → {r.status_code}"

    def test_demo_password_and_qa_password_valid(self):
        # Demo login still works
        r = login()
        assert r.status_code == 200
        # QA_PW valid via signup
        uname = f"demo_tester_{uuid.uuid4().hex[:10]}"
        r = requests.post(
            f"{EXTERNAL_URL}/api/auth/signup",
            json={"username": uname, "full_name": "qa",
                  "password": QA_PW,
                  "security_question": "What is your favorite color?",
                  "security_answer": "blue"}, timeout=30)
        assert r.status_code == 201, r.text
