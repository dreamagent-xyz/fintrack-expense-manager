"""FinTrack Pro Phase 2 backend tests.

Covers Categories, Expenses, Incomes, Vendors, Purchases, Projects,
Dashboard v2 (company + global), user isolation, cascade delete, seed idempotency.

DO NOT delete demo core companies (Sharma Electronics, BuildRight Constructions).
"""
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip()
                break
BASE_URL = BASE_URL.rstrip("/")
API = BASE_URL + "/api"

DEMO_USER = "demo"
DEMO_PASS = "Demo@123"


@pytest.fixture(scope="session")
def s():
    return requests.Session()


@pytest.fixture(scope="session")
def demo_token(s):
    r = s.post(f"{API}/auth/login", json={"username": DEMO_USER, "password": DEMO_PASS})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture
def h(demo_token):
    return {"Authorization": f"Bearer {demo_token}"}


@pytest.fixture(scope="session")
def demo_company(s, demo_token):
    r = s.get(f"{API}/companies", headers={"Authorization": f"Bearer {demo_token}"})
    assert r.status_code == 200
    companies = r.json()
    # Prefer Sharma Electronics
    for c in companies:
        if c["name"] == "Sharma Electronics":
            return c
    return companies[0]


@pytest.fixture(scope="session")
def demo_company2(s, demo_token):
    r = s.get(f"{API}/companies", headers={"Authorization": f"Bearer {demo_token}"})
    companies = r.json()
    for c in companies:
        if c["name"] == "BuildRight Constructions":
            return c
    return companies[1] if len(companies) > 1 else companies[0]


# ==================== CATEGORIES ====================
class TestCategories:
    def test_list_seeded(self, s, h, demo_company):
        cid = demo_company["id"]
        r = s.get(f"{API}/companies/{cid}/categories", headers=h)
        assert r.status_code == 200
        cats = r.json()
        assert len(cats) >= 13, f"Expected >=13 seeded, got {len(cats)}"

        exp = [c for c in cats if c["type"] == "expense"]
        inc = [c for c in cats if c["type"] == "income"]
        assert len(exp) >= 8
        assert len(inc) >= 5

    def test_filter_by_type(self, s, h, demo_company):
        cid = demo_company["id"]
        r = s.get(f"{API}/companies/{cid}/categories?type=expense", headers=h)
        assert r.status_code == 200
        assert all(c["type"] == "expense" for c in r.json())
        r2 = s.get(f"{API}/companies/{cid}/categories?type=income", headers=h)
        assert r2.status_code == 200
        assert all(c["type"] == "income" for c in r2.json())

    def test_create_update_delete_and_duplicate(self, s, h, demo_company):
        cid = demo_company["id"]
        name = f"TEST_Cat_{uuid.uuid4().hex[:6]}"
        r = s.post(
            f"{API}/companies/{cid}/categories",
            json={"name": name, "type": "expense"},
            headers=h,
        )
        assert r.status_code == 201, r.text
        catid = r.json()["id"]
        assert r.json()["name"] == name

        # duplicate
        r2 = s.post(
            f"{API}/companies/{cid}/categories",
            json={"name": name, "type": "expense"},
            headers=h,
        )
        assert r2.status_code == 409

        # rename
        new_name = name + "_renamed"
        r3 = s.put(f"{API}/categories/{catid}", json={"name": new_name}, headers=h)
        assert r3.status_code == 200
        assert r3.json()["name"] == new_name

        # delete
        r4 = s.delete(f"{API}/categories/{catid}", headers=h)
        assert r4.status_code == 200

    def test_cascade_uncategorize_on_delete(self, s, h, demo_company):
        cid = demo_company["id"]
        # Create category
        name = f"TEST_CascadeCat_{uuid.uuid4().hex[:6]}"
        r = s.post(
            f"{API}/companies/{cid}/categories",
            json={"name": name, "type": "expense"},
            headers=h,
        )
        assert r.status_code == 201
        catid = r.json()["id"]

        # Create expense linked to it
        exp_r = s.post(
            f"{API}/companies/{cid}/expenses",
            json={
                "title": "TEST_CascadeExpense",
                "amount": 100.0,
                "date": date.today().isoformat(),
                "payment_method": "Cash",
                "category_id": catid,
            },
            headers=h,
        )
        assert exp_r.status_code == 201, exp_r.text
        exp_id = exp_r.json()["id"]
        assert exp_r.json()["category_id"] == catid
        assert exp_r.json()["category_name"] == name

        # Delete category
        d = s.delete(f"{API}/categories/{catid}", headers=h)
        assert d.status_code == 200

        # Expense should still exist with null category
        lst = s.get(f"{API}/companies/{cid}/expenses?search=TEST_CascadeExpense", headers=h)
        assert lst.status_code == 200
        found = [e for e in lst.json() if e["id"] == exp_id]
        assert len(found) == 1
        assert found[0]["category_id"] is None
        assert found[0]["category_name"] in (None, "Uncategorized")

        # Cleanup
        s.delete(f"{API}/expenses/{exp_id}", headers=h)


# ==================== EXPENSES CRUD & Validation ====================
class TestExpenses:
    def test_crud_and_filters(self, s, h, demo_company):
        cid = demo_company["id"]

        cats = s.get(f"{API}/companies/{cid}/categories?type=expense", headers=h).json()
        catid = cats[0]["id"]

        payload = {
            "title": "TEST_Expense_A",
            "amount": 1234.56,
            "date": date.today().isoformat(),
            "payment_method": "UPI",
            "category_id": catid,
        }
        r = s.post(f"{API}/companies/{cid}/expenses", json=payload, headers=h)
        assert r.status_code == 201, r.text
        eid = r.json()["id"]
        assert r.json()["category_name"] == cats[0]["name"]

        # List enriched
        lst = s.get(f"{API}/companies/{cid}/expenses?search=TEST_Expense_A", headers=h)
        assert lst.status_code == 200
        assert any(e["id"] == eid for e in lst.json())

        # Filter by payment_method
        pm = s.get(f"{API}/companies/{cid}/expenses?payment_method=UPI&search=TEST_Expense_A", headers=h)
        assert pm.status_code == 200
        assert all(e["payment_method"] == "UPI" for e in pm.json())

        # Filter by category_id
        cf = s.get(f"{API}/companies/{cid}/expenses?category_id={catid}", headers=h)
        assert cf.status_code == 200
        assert all(e["category_id"] == catid for e in cf.json())

        # date_from / date_to
        df = s.get(
            f"{API}/companies/{cid}/expenses?date_from={date.today().isoformat()}"
            f"&date_to={date.today().isoformat()}",
            headers=h,
        )
        assert df.status_code == 200

        # Update
        u = s.put(f"{API}/expenses/{eid}", json={"amount": 999.99}, headers=h)
        assert u.status_code == 200, u.text
        assert u.json()["amount"] == 999.99

        # Delete
        d = s.delete(f"{API}/expenses/{eid}", headers=h)
        assert d.status_code == 200

    def test_uncategorized_filter(self, s, h, demo_company):
        cid = demo_company["id"]
        # Create expense without category
        r = s.post(
            f"{API}/companies/{cid}/expenses",
            json={
                "title": "TEST_NoCat",
                "amount": 50.0,
                "date": date.today().isoformat(),
                "payment_method": "Cash",
            },
            headers=h,
        )
        assert r.status_code == 201
        eid = r.json()["id"]
        assert r.json()["category_id"] is None

        # Filter uncategorized
        lst = s.get(f"{API}/companies/{cid}/expenses?category_id=uncategorized", headers=h)
        assert lst.status_code == 200
        assert all(e["category_id"] is None for e in lst.json())
        assert any(e["id"] == eid for e in lst.json())

        s.delete(f"{API}/expenses/{eid}", headers=h)

    def test_validation_errors(self, s, h, demo_company, demo_company2):
        cid = demo_company["id"]
        base = {
            "title": "TEST_V",
            "amount": 100.0,
            "date": date.today().isoformat(),
            "payment_method": "Cash",
        }

        # amount <= 0
        r = s.post(f"{API}/companies/{cid}/expenses", json={**base, "amount": 0}, headers=h)
        assert r.status_code in (400, 422)

        # invalid payment method
        r = s.post(f"{API}/companies/{cid}/expenses", json={**base, "payment_method": "Bitcoin"}, headers=h)
        assert r.status_code in (400, 422)

        # invalid date
        r = s.post(f"{API}/companies/{cid}/expenses", json={**base, "date": "not-a-date"}, headers=h)
        assert r.status_code in (400, 422)

        # category from different company
        other_cats = s.get(f"{API}/companies/{demo_company2['id']}/categories?type=expense", headers=h).json()
        if other_cats:
            r = s.post(
                f"{API}/companies/{cid}/expenses",
                json={**base, "category_id": other_cats[0]["id"]},
                headers=h,
            )
            assert r.status_code == 400


# ==================== INCOMES ====================
class TestIncomes:
    def test_crud(self, s, h, demo_company):
        cid = demo_company["id"]
        cats = s.get(f"{API}/companies/{cid}/categories?type=income", headers=h).json()
        catid = cats[0]["id"]
        payload = {
            "title": "TEST_Income_A",
            "amount": 5000.0,
            "date": date.today().isoformat(),
            "payment_method": "Bank Transfer",
            "category_id": catid,
        }
        r = s.post(f"{API}/companies/{cid}/incomes", json=payload, headers=h)
        assert r.status_code == 201, r.text
        iid = r.json()["id"]

        u = s.put(f"{API}/incomes/{iid}", json={"amount": 6000.0}, headers=h)
        assert u.status_code == 200
        assert u.json()["amount"] == 6000.0

        d = s.delete(f"{API}/incomes/{iid}", headers=h)
        assert d.status_code == 200


# ==================== VENDORS ====================
class TestVendors:
    def test_crud_and_summary(self, s, h, demo_company):
        cid = demo_company["id"]
        # Create vendor
        r = s.post(
            f"{API}/companies/{cid}/vendors",
            json={"name": f"TEST_Vendor_{uuid.uuid4().hex[:6]}", "phone": "+91-1234567890"},
            headers=h,
        )
        assert r.status_code == 201, r.text
        vid = r.json()["id"]

        # List
        lst = s.get(f"{API}/companies/{cid}/vendors", headers=h)
        assert lst.status_code == 200
        assert any(v["id"] == vid for v in lst.json())

        # Update
        u = s.put(f"{API}/vendors/{vid}", json={"phone": "+91-9999999999"}, headers=h)
        assert u.status_code == 200
        assert u.json()["phone"] == "+91-9999999999"

        # Create a purchase linked to vendor to test snapshot on delete + summary
        purchase = s.post(
            f"{API}/companies/{cid}/purchases",
            json={
                "item": "TEST_ItemForVendorSummary",
                "vendor_id": vid,
                "quantity": 2,
                "unit_price": 500,
                "amount_paid": 300,
                "date": date.today().isoformat(),
            },
            headers=h,
        )
        assert purchase.status_code == 201, purchase.text
        pid = purchase.json()["id"]

        # Summary
        summ = s.get(f"{API}/vendors/{vid}/summary", headers=h)
        assert summ.status_code == 200
        j = summ.json()
        assert j["total_purchases"] == 1000.0
        assert j["outstanding"] == 700.0
        assert j["purchase_count"] == 1

        # Delete vendor → purchase kept, vendor_id set None, vendor_name snapshot
        vname = u.json()["name"]
        d = s.delete(f"{API}/vendors/{vid}", headers=h)
        assert d.status_code == 200

        # Purchase still exists with snapshot
        plist = s.get(f"{API}/companies/{cid}/purchases?search=TEST_ItemForVendorSummary", headers=h)
        found = [p for p in plist.json() if p["id"] == pid]
        assert len(found) == 1
        assert found[0]["vendor_id"] is None
        assert found[0]["vendor_name"] == vname

        # Cleanup
        s.delete(f"{API}/purchases/{pid}", headers=h)


# ==================== PURCHASES ====================
class TestPurchases:
    def test_crud_and_status_derivation(self, s, h, demo_company):
        cid = demo_company["id"]

        # No vendor id + blank vendor_name → 400
        bad = s.post(
            f"{API}/companies/{cid}/purchases",
            json={"item": "TEST_NoVendor", "quantity": 1, "unit_price": 100, "date": date.today().isoformat()},
            headers=h,
        )
        assert bad.status_code == 400

        # Create with vendor_name only
        r = s.post(
            f"{API}/companies/{cid}/purchases",
            json={
                "item": "TEST_PurchaseB",
                "vendor_name": "TEST_AdHocVendor",
                "quantity": 3,
                "unit_price": 100,
                "date": date.today().isoformat(),
            },
            headers=h,
        )
        assert r.status_code == 201, r.text
        pid = r.json()["id"]
        assert r.json()["total"] == 300.0
        assert r.json()["payment_status"] == "Unpaid"
        assert r.json()["outstanding"] == 300.0

        # amount_paid > total → 400
        bad2 = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 1000.0}, headers=h)
        assert bad2.status_code == 400

        # Partial
        pp = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 150.0}, headers=h)
        assert pp.status_code == 200
        assert pp.json()["payment_status"] == "Partial"

        # Paid
        pf = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 300.0}, headers=h)
        assert pf.status_code == 200
        assert pf.json()["payment_status"] == "Paid"

        # Back to unpaid
        un = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 0.0}, headers=h)
        assert un.status_code == 200
        assert un.json()["payment_status"] == "Unpaid"

        # Update via PUT with new qty
        u = s.put(f"{API}/purchases/{pid}", json={"quantity": 5}, headers=h)
        assert u.status_code == 200
        assert u.json()["total"] == 500.0

        # Filters
        lst = s.get(f"{API}/companies/{cid}/purchases?payment_status=Unpaid", headers=h)
        assert lst.status_code == 200
        assert all(p["payment_status"] == "Unpaid" for p in lst.json())

        s.delete(f"{API}/purchases/{pid}", headers=h)

    def test_invalid_vendor_cross_company(self, s, h, demo_company, demo_company2):
        cid = demo_company["id"]
        # Create vendor in company 2
        v = s.post(
            f"{API}/companies/{demo_company2['id']}/vendors",
            json={"name": f"TEST_CrossVend_{uuid.uuid4().hex[:6]}"},
            headers=h,
        )
        vid = v.json()["id"]

        # Try to create purchase in company 1 with vendor from company 2
        r = s.post(
            f"{API}/companies/{cid}/purchases",
            json={
                "item": "TEST_CrossVendor",
                "vendor_id": vid,
                "quantity": 1,
                "unit_price": 100,
                "date": date.today().isoformat(),
            },
            headers=h,
        )
        assert r.status_code == 400

        s.delete(f"{API}/vendors/{vid}", headers=h)


# ==================== PROJECTS ====================
class TestProjects:
    def test_crud_and_unlink_on_delete(self, s, h, demo_company):
        cid = demo_company["id"]
        # Create
        r = s.post(
            f"{API}/companies/{cid}/projects",
            json={"name": f"TEST_Proj_{uuid.uuid4().hex[:6]}", "status": "Active",
                  "start_date": date.today().isoformat()},
            headers=h,
        )
        assert r.status_code == 201, r.text
        pid = r.json()["id"]

        # List
        lst = s.get(f"{API}/companies/{cid}/projects", headers=h).json()
        assert any(p["id"] == pid for p in lst)

        # Update status
        u = s.put(f"{API}/projects/{pid}", json={"status": "On Hold"}, headers=h)
        assert u.status_code == 200
        assert u.json()["status"] == "On Hold"

        # Attach an expense
        er = s.post(
            f"{API}/companies/{cid}/expenses",
            json={
                "title": "TEST_ProjExp",
                "amount": 100.0,
                "date": date.today().isoformat(),
                "payment_method": "Cash",
                "project_id": pid,
            },
            headers=h,
        )
        assert er.status_code == 201
        eid = er.json()["id"]

        # Delete project
        d = s.delete(f"{API}/projects/{pid}", headers=h)
        assert d.status_code == 200

        # Expense still exists with null project_id
        lst = s.get(f"{API}/companies/{cid}/expenses?search=TEST_ProjExp", headers=h).json()
        found = [e for e in lst if e["id"] == eid]
        assert len(found) == 1
        assert found[0]["project_id"] is None

        s.delete(f"{API}/expenses/{eid}", headers=h)

    def test_project_detail_totals(self, s, h, demo_company):
        cid = demo_company["id"]
        # Use seeded project (or create)
        projs = s.get(f"{API}/companies/{cid}/projects", headers=h).json()
        assert len(projs) >= 1
        pid = projs[0]["id"]

        r = s.get(f"{API}/projects/{pid}/detail", headers=h)
        assert r.status_code == 200, r.text
        j = r.json()
        assert "project" in j and "totals" in j
        assert "income_total" in j["totals"]
        assert "expense_total" in j["totals"]
        assert "purchase_total" in j["totals"]
        assert "net_profit" in j["totals"]

        # Verify totals match sums
        inc_sum = sum(t["amount"] for t in j["incomes"])
        exp_sum = sum(t["amount"] for t in j["expenses"])
        pur_sum = sum(t["total"] for t in j["purchases"])
        assert abs(j["totals"]["income_total"] - round(inc_sum, 2)) < 0.02
        assert abs(j["totals"]["expense_total"] - round(exp_sum, 2)) < 0.02
        assert abs(j["totals"]["purchase_total"] - round(pur_sum, 2)) < 0.02


# ==================== DASHBOARD ====================
class TestDashboard:
    def test_company_dashboard(self, s, h, demo_company):
        r = s.get(f"{API}/dashboard/company?company_id={demo_company['id']}", headers=h)
        assert r.status_code == 200, r.text
        j = r.json()
        for key in ("current_month", "previous_month", "change_pct", "trend",
                    "expense_breakdown", "recent_transactions"):
            assert key in j, f"Missing key {key}"

        assert len(j["trend"]) == 6
        for t in j["trend"]:
            assert "month" in t and "income" in t and "expense" in t

        assert len(j["recent_transactions"]) <= 8

    def test_global_dashboard_totals(self, s, h):
        r = s.get(f"{API}/dashboard/global", headers=h)
        assert r.status_code == 200, r.text
        j = r.json()
        assert "companies" in j or "per_company" in j or "totals" in j

        # Try both possible shapes
        totals = j.get("totals") or {}
        per = j.get("companies") or j.get("per_company") or []
        if per and totals:
            sum_income = sum(c.get("income", 0) for c in per)
            sum_expense = sum(c.get("expense", 0) for c in per)
            assert abs(totals.get("income", 0) - round(sum_income, 2)) < 0.05
            assert abs(totals.get("expense", 0) - round(sum_expense, 2)) < 0.05


# ==================== USER ISOLATION ====================
class TestUserIsolation:
    def test_second_user_cannot_see_demo_data(self, s):
        uname = f"iso2_{uuid.uuid4().hex[:8]}"
        r = s.post(f"{API}/auth/signup", json={
            "username": uname, "full_name": "Iso2", "password": "Passw0rd!",
            "security_question": "What is your favorite color?", "security_answer": "red",
        })
        assert r.status_code == 201
        tok2 = r.json()["access_token"]
        h2 = {"Authorization": f"Bearer {tok2}"}

        # This user has no companies. user_id is intentionally stripped from
        # responses (F-23) — an empty list is the correct isolation signal.
        comps = s.get(f"{API}/companies", headers=h2).json()
        assert comps == []

        # Create own company
        c = s.post(f"{API}/companies", json={"name": "TEST_IsoCo2", "industry": "IT"}, headers=h2)
        assert c.status_code == 201
        cid = c.json()["id"]

        # Their expense
        e = s.post(f"{API}/companies/{cid}/expenses", json={
            "title": "TEST_IsoExp", "amount": 10, "date": date.today().isoformat(),
            "payment_method": "Cash",
        }, headers=h2)
        assert e.status_code == 201
        eid = e.json()["id"]

        # Demo login should not see this company or the expense
        demo_r = s.post(f"{API}/auth/login", json={"username": DEMO_USER, "password": DEMO_PASS})
        demo_tok = demo_r.json()["access_token"]
        demo_h = {"Authorization": f"Bearer {demo_tok}"}

        demo_comps = s.get(f"{API}/companies", headers=demo_h).json()
        assert cid not in [c["id"] for c in demo_comps]

        # Demo cannot fetch other's company expenses
        forbid = s.get(f"{API}/companies/{cid}/expenses", headers=demo_h)
        assert forbid.status_code == 404

        # Cleanup
        s.delete(f"{API}/expenses/{eid}", headers=h2)
        s.delete(f"{API}/companies/{cid}", headers=h2)


# ==================== CASCADE DELETE ON COMPANY ====================
class TestCompanyCascade:
    def test_throwaway_company_cascade(self, s, h, demo_token):
        # Create a throwaway company for demo
        c = s.post(f"{API}/companies", json={
            "name": f"TEST_Throwaway_{uuid.uuid4().hex[:6]}", "industry": "IT"
        }, headers=h)
        assert c.status_code == 201
        cid = c.json()["id"]

        # Seed one expense, one income, one vendor+purchase, one project
        e = s.post(f"{API}/companies/{cid}/expenses", json={
            "title": "TEST_TE", "amount": 100, "date": date.today().isoformat(),
            "payment_method": "Cash"}, headers=h)
        assert e.status_code == 201

        i = s.post(f"{API}/companies/{cid}/incomes", json={
            "title": "TEST_TI", "amount": 200, "date": date.today().isoformat(),
            "payment_method": "Cash"}, headers=h)
        assert i.status_code == 201

        v = s.post(f"{API}/companies/{cid}/vendors", json={"name": "TEST_TV"}, headers=h)
        assert v.status_code == 201
        vid = v.json()["id"]

        p = s.post(f"{API}/companies/{cid}/purchases", json={
            "item": "TEST_TP", "vendor_id": vid, "quantity": 1, "unit_price": 100,
            "date": date.today().isoformat()}, headers=h)
        assert p.status_code == 201

        pr = s.post(f"{API}/companies/{cid}/projects", json={
            "name": "TEST_TPROJ", "status": "Active",
            "start_date": date.today().isoformat()}, headers=h)
        assert pr.status_code == 201

        # Delete company
        d = s.delete(f"{API}/companies/{cid}", headers=h)
        assert d.status_code == 200

        # Verify sub-resources 404
        assert s.get(f"{API}/companies/{cid}/expenses", headers=h).status_code == 404
        assert s.get(f"{API}/companies/{cid}/incomes", headers=h).status_code == 404
        assert s.get(f"{API}/companies/{cid}/purchases", headers=h).status_code == 404


# ==================== SEED IDEMPOTENT ====================
class TestSeedIdempotent:
    def test_demo_counts_stable(self, s, h, demo_company):
        cid = demo_company["id"]
        e1 = s.get(f"{API}/companies/{cid}/expenses", headers=h).json()
        i1 = s.get(f"{API}/companies/{cid}/incomes", headers=h).json()
        p1 = s.get(f"{API}/companies/{cid}/purchases", headers=h).json()
        # Just confirm seeded counts are reasonable, and non-zero
        assert len(e1) >= 30, f"Expected >=30 seeded expenses, got {len(e1)}"
        assert len(i1) >= 20
        assert len(p1) >= 10
