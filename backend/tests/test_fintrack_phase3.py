"""Phase 3 backend tests: employees, loans, assets, budgets, notes, reminders."""
import os
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # Fallback for tests running against local backend
    BASE_URL = "http://localhost:8001"


@pytest.fixture(scope="module")
def token():
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"username": "demo", "password": "Demo@123"},
        timeout=15,
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def headers(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def companies(headers):
    r = requests.get(f"{BASE_URL}/api/companies", headers=headers, timeout=15)
    assert r.status_code == 200
    data = r.json()
    assert len(data) >= 2
    return data


@pytest.fixture(scope="module")
def buildright(companies):
    c = next((c for c in companies if "BuildRight" in c["name"]), None)
    assert c is not None
    return c


@pytest.fixture(scope="module")
def sharma(companies):
    c = next((c for c in companies if "Sharma" in c["name"]), None)
    assert c is not None
    return c


# --------- Employees ---------
class TestEmployees:
    def test_list_seeded(self, headers, buildright):
        r = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/employees",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        emps = r.json()
        assert len(emps) >= 5, f"expected >=5 BuildRight employees, got {len(emps)}"

    def test_isolation_sharma(self, headers, sharma, buildright):
        r = requests.get(
            f"{BASE_URL}/api/companies/{sharma['id']}/employees",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        s_emps = r.json()
        assert len(s_emps) >= 3
        r2 = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/employees",
            headers=headers, timeout=15,
        )
        b_ids = {e["id"] for e in r2.json()}
        s_ids = {e["id"] for e in s_emps}
        assert not (b_ids & s_ids), "employee lists overlap across companies"

    def test_crud(self, headers, buildright):
        payload = {
            "name": "TEST_Emp",
            "designation": "Tester",
            "join_date": "2026-01-15",
            "monthly_salary": 40000,
            "status": "Active",
        }
        r = requests.post(
            f"{BASE_URL}/api/companies/{buildright['id']}/employees",
            json=payload, headers=headers, timeout=15,
        )
        assert r.status_code == 201, r.text
        emp = r.json()
        assert emp["name"] == "TEST_Emp"
        assert emp["monthly_salary"] == 40000
        eid = emp["id"]

        # update
        r = requests.put(
            f"{BASE_URL}/api/employees/{eid}",
            json={"monthly_salary": 45000},
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        assert r.json()["monthly_salary"] == 45000

        # delete
        r = requests.delete(
            f"{BASE_URL}/api/employees/{eid}", headers=headers, timeout=15
        )
        assert r.status_code == 200


class TestPayroll:
    def test_payroll_grid(self, headers, buildright):
        today = date.today()
        r = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/payroll/{today.year}/{today.month}",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        data = r.json()
        assert "rows" in data and "totals" in data
        assert data["year"] == today.year
        assert data["month"] == today.month

    def test_salary_payment_creates_expense_and_reverts(self, headers, buildright):
        # Create fresh employee to avoid conflicting w/ seeded
        emp_payload = {
            "name": "TEST_PayrollEmp",
            "designation": "Tester",
            "join_date": "2026-01-01",
            "monthly_salary": 30000,
            "status": "Active",
        }
        r = requests.post(
            f"{BASE_URL}/api/companies/{buildright['id']}/employees",
            json=emp_payload, headers=headers, timeout=15,
        )
        assert r.status_code == 201
        eid = r.json()["id"]
        try:
            today = date.today()
            pay = {
                "year": today.year,
                "month": today.month,
                "base_amount": 30000,
                "bonus": 2000,
                "deductions": 500,
                "payment_date": today.isoformat(),
                "payment_method": "Bank Transfer",
                "status": "Paid",
            }
            r = requests.post(
                f"{BASE_URL}/api/employees/{eid}/salary-payments",
                json=pay, headers=headers, timeout=15,
            )
            assert r.status_code == 201, r.text
            p = r.json()
            assert p["net_amount"] == 31500.0
            assert p["expense_id"], "expense should be created for Paid salary"
            pid = p["id"]
            exp_id = p["expense_id"]

            # verify expense exists
            r = requests.get(
                f"{BASE_URL}/api/companies/{buildright['id']}/expenses",
                headers=headers, timeout=15,
            )
            assert r.status_code == 200
            expenses = r.json() if isinstance(r.json(), list) else r.json().get("items", [])
            assert any(e["id"] == exp_id for e in expenses), "linked expense not found"

            # Flip to Pending -> expense removed
            r = requests.put(
                f"{BASE_URL}/api/salary-payments/{pid}",
                json={"status": "Pending"},
                headers=headers, timeout=15,
            )
            assert r.status_code == 200
            assert r.json()["expense_id"] is None
            r = requests.get(
                f"{BASE_URL}/api/companies/{buildright['id']}/expenses",
                headers=headers, timeout=15,
            )
            expenses = r.json() if isinstance(r.json(), list) else r.json().get("items", [])
            assert not any(e["id"] == exp_id for e in expenses)
        finally:
            requests.delete(f"{BASE_URL}/api/employees/{eid}", headers=headers, timeout=15)


# --------- Loans ---------
class TestLoans:
    def test_loans_summary_and_seeded(self, headers, buildright):
        r = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/loans",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        loans = r.json()
        assert len(loans) >= 2
        hdfc = next((l for l in loans if "HDFC" in l["party_name"]), None)
        assert hdfc is not None
        # EMI formula check: P=1500000 r=11.5 n=24 Reducing
        assert abs(hdfc["emi_amount"] - 70260.47) < 5.0, (
            f"HDFC EMI {hdfc['emi_amount']} != expected ~70260.47"
        )

    def test_loan_detail_and_pay_flow(self, headers, buildright):
        loans = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/loans",
            headers=headers, timeout=15,
        ).json()
        hdfc = next(l for l in loans if "HDFC" in l["party_name"])
        r = requests.get(
            f"{BASE_URL}/api/loans/{hdfc['id']}/detail",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        detail = r.json()
        insts = detail["installments"]
        assert len(insts) == 24
        # Monotonic remaining balance
        balances = [i["remaining_balance"] for i in insts]
        for a, b in zip(balances, balances[1:]):
            assert b <= a + 0.01, f"balance not monotonically decreasing: {a} -> {b}"
        assert balances[-1] < 1.0

        # Pay first pending installment
        pending = next(i for i in insts if i["status"] == "Pending")
        r = requests.patch(
            f"{BASE_URL}/api/loan-installments/{pending['id']}/pay",
            json={},
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        paid = r.json()
        assert paid["status"] == "Paid"
        assert paid["expense_id"], "Taken loan installment must auto-create expense"

        # Unpay
        r = requests.patch(
            f"{BASE_URL}/api/loan-installments/{pending['id']}/unpay",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        assert r.json()["expense_id"] is None


# --------- Assets ---------
class TestAssets:
    def test_assets_seeded(self, headers, buildright):
        r = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/assets",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        assets = r.json()
        assert len(assets) >= 4

    def test_assets_summary(self, headers, buildright):
        r = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/assets/summary",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        s = r.json()
        assert "sold_gain_loss" in s
        assert "count_in_use" in s

    def test_sell_asset(self, headers, buildright):
        # Create a fresh asset then sell it
        r = requests.post(
            f"{BASE_URL}/api/companies/{buildright['id']}/assets",
            json={
                "name": "TEST_Asset",
                "asset_type": "Equipment",
                "purchase_date": "2026-01-01",
                "purchase_cost": 10000,
            },
            headers=headers, timeout=15,
        )
        assert r.status_code == 201
        aid = r.json()["id"]
        try:
            r = requests.post(
                f"{BASE_URL}/api/assets/{aid}/sell",
                json={"sale_price": 12000, "sale_date": "2026-08-01"},
                headers=headers, timeout=15,
            )
            assert r.status_code == 200
            sold = r.json()
            assert sold["status"] == "Sold"
            assert sold["gain_loss"] == 2000.0
        finally:
            requests.delete(f"{BASE_URL}/api/assets/{aid}", headers=headers, timeout=15)


# --------- Budgets ---------
class TestBudgets:
    def test_budgets_month(self, headers, buildright):
        today = date.today()
        r = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/budgets/{today.year}/{today.month}",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        data = r.json()
        assert "rows" in data
        # rows have state
        for row in data["rows"]:
            assert row["state"] in ("ok", "warn", "over", "unset")

    def test_upsert_and_delete_budget(self, headers, buildright):
        today = date.today()
        # Get a category id
        r = requests.get(
            f"{BASE_URL}/api/companies/{buildright['id']}/budgets/{today.year}/{today.month}",
            headers=headers, timeout=15,
        )
        rows = r.json()["rows"]
        cat_id = rows[0]["category_id"]
        # set
        r = requests.put(
            f"{BASE_URL}/api/companies/{buildright['id']}/budgets/{today.year}/{today.month}/{cat_id}",
            json={"amount": 5000},
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        # delete
        r = requests.delete(
            f"{BASE_URL}/api/companies/{buildright['id']}/budgets/{today.year}/{today.month}/{cat_id}",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200

    def test_copy_from_last(self, headers, buildright):
        today = date.today()
        r = requests.post(
            f"{BASE_URL}/api/companies/{buildright['id']}/budgets/{today.year}/{today.month}/copy-from-last",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        assert "copied" in r.json()


# --------- Notes ---------
class TestNotes:
    def test_list_notes(self, headers):
        r = requests.get(f"{BASE_URL}/api/notes", headers=headers, timeout=15)
        assert r.status_code == 200
        notes = r.json()
        assert len(notes) >= 4

    def test_create_pin_delete(self, headers):
        r = requests.post(
            f"{BASE_URL}/api/notes",
            json={"title": "TEST_Note", "body": "hi", "color_tag": "amber"},
            headers=headers, timeout=15,
        )
        assert r.status_code == 201
        nid = r.json()["id"]
        try:
            r = requests.patch(
                f"{BASE_URL}/api/notes/{nid}/pin",
                headers=headers, timeout=15,
            )
            assert r.status_code == 200
            assert r.json()["is_pinned"] is True
        finally:
            requests.delete(f"{BASE_URL}/api/notes/{nid}", headers=headers, timeout=15)


# --------- Reminders ---------
class TestReminders:
    def test_bell_endpoint(self, headers):
        r = requests.get(f"{BASE_URL}/api/reminders/bell", headers=headers, timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert "count" in data
        assert "items" in data
        assert data["count"] >= 1, "expected at least 1 overdue/today reminder from seed"

    def test_buckets(self, headers):
        r = requests.get(f"{BASE_URL}/api/reminders", headers=headers, timeout=15)
        assert r.status_code == 200
        b = r.json()
        for k in ("overdue", "today", "upcoming"):
            assert k in b
        total = len(b["overdue"]) + len(b["today"]) + len(b["upcoming"])
        assert total >= 4

    def test_create_toggle_delete_reminder(self, headers):
        r = requests.post(
            f"{BASE_URL}/api/reminders",
            json={"title": "TEST_Rem", "due_at": "2026-12-31"},
            headers=headers, timeout=15,
        )
        assert r.status_code == 201, r.text
        rid = r.json()["id"]
        try:
            r = requests.patch(
                f"{BASE_URL}/api/reminders/{rid}/done",
                headers=headers, timeout=15,
            )
            assert r.status_code == 200
            assert r.json()["status"] == "Done"
        finally:
            requests.delete(f"{BASE_URL}/api/reminders/{rid}", headers=headers, timeout=15)


# --------- Dashboard consistency ---------
class TestDashboard:
    def test_summary_consistency(self, headers, buildright):
        r = requests.get(
            f"{BASE_URL}/api/dashboard/summary?company_id={buildright['id']}",
            headers=headers, timeout=15,
        )
        assert r.status_code == 200
        d = r.json()
        assert abs(d["net_profit"] - (d["total_income"] - d["total_expenses"])) < 0.5
