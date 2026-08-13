"""
F-20 and BONUS bug re-verification for /api/reports.

Tests:
- Garbage year/month query params => 422
- Invalid custom-period dates => 422 (not 500)
- Valid regressions still return 200
"""
import os
import pytest
import requests

BASE_URL = "http://localhost:8001"  # direct-hit per review request
EXTERNAL_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")

DEMO_USER = "demo"
DEMO_PW = "Demo@123"


def _login(base=BASE_URL):
    r = requests.post(
        f"{base}/api/auth/login",
        json={"username": DEMO_USER, "password": DEMO_PW},
        timeout=30,
    )
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def token():
    return _login()


@pytest.fixture(scope="module")
def headers(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def cid(headers):
    r = requests.get(f"{BASE_URL}/api/companies", headers=headers, timeout=30)
    assert r.status_code == 200
    companies = r.json()
    assert len(companies) > 0, "demo user must have at least one company"
    return companies[0]["id"]


# ================= F-20: year / month validation =================
class TestF20YearMonthValidation:
    @pytest.mark.parametrize(
        "params",
        [
            {"year": "-1"},
            {"month": "13"},
            {"month": "0"},
            {"year": "abc"},
            {"year": "1999"},
            {"year": "2101"},
            {"month": "abc"},
            {"year": "2026", "month": "-5"},
        ],
    )
    def test_invalid_year_month_returns_422(self, headers, cid, params):
        query = {"period": "this_month", "scope": "company", "company_id": cid, **params}
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 422, (
            f"expected 422 for params={params}, got {r.status_code}: {r.text[:200]}"
        )

    def test_valid_year_month_returns_200(self, headers, cid):
        query = {
            "period": "this_month",
            "scope": "company",
            "company_id": cid,
            "year": "2026",
            "month": "8",
        }
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 200, f"{r.status_code}: {r.text[:200]}"
        assert "meta" in r.json()


# ================= BONUS: custom-period validation =================
class TestCustomPeriodValidation:
    def test_garbage_start_end_returns_422(self, headers, cid):
        query = {
            "period": "custom",
            "scope": "company",
            "company_id": cid,
            "start_date": "abc",
            "end_date": "xyz",
        }
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 422, f"expected 422, got {r.status_code}: {r.text[:200]}"
        assert "Invalid start_date/end_date" in r.json().get("detail", "")

    def test_garbage_start_only_returns_422(self, headers, cid):
        query = {
            "period": "custom",
            "scope": "company",
            "company_id": cid,
            "start_date": "abc",
            "end_date": "2026-08-31",
        }
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 422

    def test_missing_start_end_returns_422(self, headers, cid):
        query = {"period": "custom", "scope": "company", "company_id": cid}
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 422
        assert "required for custom period" in r.json().get("detail", "")

    def test_end_before_start_returns_422(self, headers, cid):
        query = {
            "period": "custom",
            "scope": "company",
            "company_id": cid,
            "start_date": "2026-06-30",
            "end_date": "2026-01-01",
        }
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 422
        assert "end_date cannot be before start_date" in r.json().get("detail", "")

    def test_valid_custom_period_returns_200(self, headers, cid):
        query = {
            "period": "custom",
            "scope": "company",
            "company_id": cid,
            "start_date": "2026-01-01",
            "end_date": "2026-06-30",
        }
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 200, f"{r.status_code}: {r.text[:200]}"


# ================= Regression: valid period selectors =================
class TestReportPeriodsRegression:
    @pytest.mark.parametrize("period", ["this_month", "last_month", "this_quarter", "this_fy"])
    def test_period_returns_200(self, headers, cid, period):
        query = {"period": period, "scope": "company", "company_id": cid}
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 200, f"{period} => {r.status_code}: {r.text[:200]}"
        body = r.json()
        assert body["meta"]["period"] == period
        assert "profit_and_loss" in body

    def test_scope_all_aggregates(self, headers):
        query = {"period": "this_month", "scope": "all"}
        r = requests.get(f"{BASE_URL}/api/reports", headers=headers, params=query, timeout=30)
        assert r.status_code == 200
        body = r.json()
        assert body["meta"]["scope"] == "all"
        assert isinstance(body["meta"].get("company_ids", []), list)

    def test_fy_label_format(self, headers, cid):
        r = requests.get(
            f"{BASE_URL}/api/reports",
            headers=headers,
            params={"period": "this_fy", "scope": "company", "company_id": cid},
            timeout=30,
        )
        assert r.status_code == 200
        label = r.json()["meta"]["label"]
        # Server 'today' is 2026-08-12 => FY 2026-27
        assert "2026" in label and "27" in label


# ================= Sanity checks =================
class TestSanity:
    def test_login_works(self):
        r = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"username": DEMO_USER, "password": DEMO_PW},
            timeout=30,
        )
        assert r.status_code == 200
        assert "access_token" in r.json()

    def test_openapi_json_ok(self):
        r = requests.get(f"{BASE_URL}/api/openapi.json", timeout=30)
        assert r.status_code == 200

    def test_docs_disabled(self):
        r = requests.get(f"{BASE_URL}/api/docs", timeout=30)
        assert r.status_code == 404
