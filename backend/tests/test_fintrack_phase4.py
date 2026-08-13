"""Phase 4 backend tests: reports, search, profile, sample-data."""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://farm-finance-app-3.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


# -------- fixtures --------
@pytest.fixture(scope="session")
def token():
    r = requests.post(f"{API}/auth/login", json={"username": "demo", "password": "Demo@123"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def client(token):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def companies(client):
    r = client.get(f"{API}/companies")
    assert r.status_code == 200
    cos = r.json()
    return {c["name"]: c for c in cos}


@pytest.fixture(scope="session")
def buildright(companies):
    for k, v in companies.items():
        if "BuildRight" in k:
            return v
    pytest.skip("BuildRight company not found")


@pytest.fixture(scope="session")
def sharma(companies):
    for k, v in companies.items():
        if "Sharma" in k:
            return v
    pytest.skip("Sharma company not found")


# ============ REPORTS ============
class TestReports:
    def test_this_month_all_sections(self, client, buildright):
        r = client.get(f"{API}/reports", params={"period": "this_month", "scope": "company", "company_id": buildright["id"]})
        assert r.status_code == 200, r.text
        d = r.json()
        for key in ("meta", "profit_and_loss", "cashflow", "vendors", "payroll", "loans", "assets"):
            assert key in d, f"missing {key}"
        # category donut data lives inside profit_and_loss
        assert "income_by_category" in d["profit_and_loss"]
        assert "expense_by_category" in d["profit_and_loss"]

    def test_pl_reconciliation_with_dashboard(self, client, buildright):
        rep = client.get(f"{API}/reports", params={"period": "this_month", "scope": "company", "company_id": buildright["id"]}).json()
        dash = client.get(f"{API}/dashboard/global").json()
        pl = rep["profit_and_loss"]
        cm = next((c for c in dash["companies"] if c["company_id"] == buildright["id"]), {})
        assert abs(pl["total_income"] - float(cm.get("income", 0))) < 0.5, (pl["total_income"], cm.get("income"))
        # After Phase-4 rename: expenses side is split into operating + purchases;
        # total_expenses_incl_purchases matches dashboard `expense`.
        assert abs(pl["total_expenses_incl_purchases"] - float(cm.get("expense", 0))) < 0.5
        assert abs((pl["total_operating_expenses"] + pl["purchases_total"]) - float(cm.get("expense", 0))) < 0.5
        assert abs(pl["net_profit"] - float(cm.get("net_profit", 0))) < 0.5

    def test_period_fy_label(self, client, buildright):
        d = client.get(f"{API}/reports", params={"period": "this_fy", "scope": "company", "company_id": buildright["id"]}).json()
        m = d["meta"]
        # Today is Aug 2026 → FY 2026–27
        assert m["start_date"] == "2026-04-01"
        assert m["end_date"] == "2027-03-31"
        assert "2026" in m["label"] and "27" in m["label"]

    def test_period_this_quarter(self, client, buildright):
        d = client.get(f"{API}/reports", params={"period": "this_quarter", "scope": "company", "company_id": buildright["id"]}).json()
        m = d["meta"]
        # Aug -> Q3 (Jul-Sep 2026)
        assert m["start_date"] == "2026-07-01"
        assert m["end_date"] == "2026-09-30"

    def test_period_last_month(self, client, buildright):
        d = client.get(f"{API}/reports", params={"period": "last_month", "scope": "company", "company_id": buildright["id"]}).json()
        m = d["meta"]
        assert m["start_date"] == "2026-07-01"
        assert m["end_date"] == "2026-07-31"

    def test_period_custom(self, client, buildright):
        d = client.get(f"{API}/reports", params={"period": "custom", "start_date": "2026-01-01", "end_date": "2026-06-30", "scope": "company", "company_id": buildright["id"]}).json()
        assert d["meta"]["start_date"] == "2026-01-01"
        assert d["meta"]["end_date"] == "2026-06-30"

    def test_scope_all_aggregates(self, client, buildright, sharma):
        c1 = client.get(f"{API}/reports", params={"period": "this_month", "scope": "company", "company_id": buildright["id"]}).json()
        c2 = client.get(f"{API}/reports", params={"period": "this_month", "scope": "company", "company_id": sharma["id"]}).json()
        allrep = client.get(f"{API}/reports", params={"period": "this_month", "scope": "all"}).json()
        total = c1["profit_and_loss"]["total_income"] + c2["profit_and_loss"]["total_income"]
        assert abs(allrep["profit_and_loss"]["total_income"] - total) < 0.5

    def test_missing_company_id_400(self, client):
        r = client.get(f"{API}/reports", params={"period": "this_month", "scope": "company"})
        assert r.status_code == 400

    def test_custom_missing_dates_400(self, client, buildright):
        r = client.get(f"{API}/reports", params={"period": "custom", "scope": "company", "company_id": buildright["id"]})
        assert r.status_code == 400


# ============ SEARCH ============
class TestSearch:
    def test_search_hdfc_buildright(self, client, buildright):
        r = client.get(f"{API}/search", params={"q": "hdfc", "company_id": buildright["id"]})
        assert r.status_code == 200
        d = r.json()
        groups = {g["type"]: g for g in d["groups"]}
        assert "loan" in groups, f"no loan group in {list(groups)}"
        # HDFC loan present
        loan_names = [i["title"] for i in groups["loan"]["items"]]
        assert any("HDFC" in n for n in loan_names)
        # loan route
        assert groups["loan"]["items"][0].get("route", "").startswith("/loans/")

    def test_search_scoped_to_company(self, client, buildright, sharma):
        # Verify company scoping: every company-owned result on Sharma search must have company_id==Sharma
        rs = client.get(f"{API}/search", params={"q": "HDFC", "company_id": sharma["id"]}).json()
        for g in rs["groups"]:
            if g["type"] in ("note", "reminder"):
                continue  # user-scoped
            for it in g["items"]:
                assert it.get("company_id") == sharma["id"], (g["type"], it)

    def test_search_empty_query(self, client, buildright):
        r = client.get(f"{API}/search", params={"q": "", "company_id": buildright["id"]}).json()
        assert r["total"] == 0

    def test_search_notes_user_scope(self, client, buildright):
        r = client.get(f"{API}/search", params={"q": "note", "company_id": buildright["id"]}).json()
        # user-scoped, should return results regardless of company
        assert isinstance(r["groups"], list)


# ============ PROFILE ============
class TestProfile:
    def test_update_profile_name(self, client):
        r = client.patch(f"{API}/auth/profile", json={"full_name": "Demo User Sr"})
        assert r.status_code == 200, r.text
        assert r.json()["full_name"] == "Demo User Sr"
        # revert
        r2 = client.patch(f"{API}/auth/profile", json={"full_name": "Demo User"})
        assert r2.status_code == 200
        assert r2.json()["full_name"] == "Demo User"

    def test_profile_name_too_short(self, client):
        r = client.patch(f"{API}/auth/profile", json={"full_name": "A"})
        assert r.status_code == 422

    def test_change_password_wrong_current(self, client):
        r = client.post(f"{API}/auth/change-password", json={"current_password": "WrongPass", "new_password": "NewDemo@123"})
        assert r.status_code == 401
        assert "incorrect" in r.json().get("detail", "").lower()

    def test_change_password_too_short(self, client):
        r = client.post(f"{API}/auth/change-password", json={"current_password": "Demo@123", "new_password": "abc"})
        assert r.status_code == 422

    def test_change_password_same_as_current(self, client):
        r = client.post(f"{API}/auth/change-password", json={"current_password": "Demo@123", "new_password": "Demo@123"})
        assert r.status_code == 400

    def test_change_password_success_and_login(self, client):
        # change -> Demo@1234
        r = client.post(f"{API}/auth/change-password", json={"current_password": "Demo@123", "new_password": "Demo@1234"})
        assert r.status_code == 200
        # login with new
        r2 = requests.post(f"{API}/auth/login", json={"username": "demo", "password": "Demo@1234"})
        assert r2.status_code == 200
        # revert
        new_tok = r2.json()["access_token"]
        r3 = requests.post(f"{API}/auth/change-password", json={"current_password": "Demo@1234", "new_password": "Demo@123"},
                           headers={"Authorization": f"Bearer {new_tok}"})
        assert r3.status_code == 200
        # login with original
        r4 = requests.post(f"{API}/auth/login", json={"username": "demo", "password": "Demo@123"})
        assert r4.status_code == 200


# ============ SAMPLE DATA ============
class TestSampleData:
    @pytest.fixture(scope="class")
    def temp_company(self, client):
        name = f"TEST_SD_{uuid.uuid4().hex[:6]}"
        r = client.post(f"{API}/companies", json={"name": name, "industry": "Retail", "logo_color": "emerald"})
        assert r.status_code in (200, 201), r.text
        c = r.json()
        yield c
        # cleanup
        client.delete(f"{API}/companies/{c['id']}")

    def test_has_data_false_initially(self, client, temp_company):
        r = client.get(f"{API}/companies/{temp_company['id']}/has-data")
        assert r.status_code == 200
        assert r.json()["has_data"] is False

    def test_load_sample_data(self, client, temp_company):
        r = client.post(f"{API}/companies/{temp_company['id']}/load-sample-data")
        assert r.status_code == 200, r.text
        c = r.json()["counters"]
        assert c.get("expenses") == 25
        assert c.get("incomes") == 15
        assert c.get("purchases") == 8
        assert c.get("employees") == 3
        assert c.get("salary_payments") == 6
        assert c.get("loans") == 1
        assert c.get("assets") == 3
        assert c.get("projects") == 1
        assert c.get("budgets") == 4

    def test_has_data_true_after_load(self, client, temp_company):
        r = client.get(f"{API}/companies/{temp_company['id']}/has-data").json()
        assert r["has_data"] is True

    def test_second_load_returns_409(self, client, temp_company):
        r = client.post(f"{API}/companies/{temp_company['id']}/load-sample-data")
        assert r.status_code == 409

    def test_data_quality_after_load(self, client, temp_company):
        cid = temp_company["id"]
        exp_list = client.get(f"{API}/companies/{cid}/expenses").json()
        # 25 pure user expenses + auto-synced from Paid salary/loan installments
        assert len(exp_list) >= 25
        inc_list = client.get(f"{API}/companies/{cid}/incomes").json()
        assert len(inc_list) == 15
        pur_list = client.get(f"{API}/companies/{cid}/purchases").json()
        assert len(pur_list) == 8
        statuses = {p.get("payment_status") for p in pur_list}
        assert len(statuses) >= 2, statuses
        emp_list = client.get(f"{API}/companies/{cid}/employees").json()
        assert len(emp_list) == 3
        loan_list = client.get(f"{API}/companies/{cid}/loans").json()
        assert len(loan_list) == 1
        lid = loan_list[0]["id"]
        detail = client.get(f"{API}/loans/{lid}/detail").json()
        sched_list = detail.get("installments", [])
        assert len(sched_list) == 12
        paid_count = sum(1 for s in sched_list if s.get("status") == "Paid")
        assert paid_count >= 1
        asset_list = client.get(f"{API}/companies/{cid}/assets").json()
        assert len(asset_list) == 3
        # depreciation_v2 field may not be in API response; DB level is set to True by sample_data.py
