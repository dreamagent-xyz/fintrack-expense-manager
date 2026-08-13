"""Regression tests for purchase overpayment 400 handling (iteration 3)."""
import os
import uuid
from datetime import date
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    with open("/app/frontend/.env") as _f:
        for line in _f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip()
BASE_URL = BASE_URL.rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def s():
    return requests.Session()


@pytest.fixture(scope="module")
def h(s):
    r = s.post(f"{API}/auth/login", json={"username": "demo", "password": "Demo@123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def cid(s, h):
    r = s.get(f"{API}/companies", headers=h)
    assert r.status_code == 200
    return r.json()[0]["id"]


@pytest.fixture()
def purchase(s, h, cid):
    r = s.post(
        f"{API}/companies/{cid}/purchases",
        json={
            "item": f"TEST_Overpay_{uuid.uuid4().hex[:6]}",
            "vendor_name": "TEST_OverpayVendor",
            "quantity": 2,
            "unit_price": 100,
            "date": date.today().isoformat(),
        },
        headers=h,
    )
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    yield r.json()
    s.delete(f"{API}/purchases/{pid}", headers=h)


class TestOverpayGuards:
    def test_patch_payment_overpay_400(self, s, h, purchase):
        pid = purchase["id"]  # total 200
        r = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 999.0}, headers=h)
        assert r.status_code == 400
        assert "exceed" in r.json().get("detail", "").lower()

    def test_patch_payment_equal_paid(self, s, h, purchase):
        pid = purchase["id"]
        r = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 200.0}, headers=h)
        assert r.status_code == 200
        assert r.json()["payment_status"] == "Paid"

    def test_patch_payment_partial(self, s, h, purchase):
        pid = purchase["id"]
        r = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 50.0}, headers=h)
        assert r.status_code == 200
        assert r.json()["payment_status"] == "Partial"

    def test_patch_payment_zero_unpaid(self, s, h, purchase):
        pid = purchase["id"]
        r = s.patch(f"{API}/purchases/{pid}/payment", json={"amount_paid": 0.0}, headers=h)
        assert r.status_code == 200
        assert r.json()["payment_status"] == "Unpaid"

    def test_post_purchase_overpay_400(self, s, h, cid):
        r = s.post(
            f"{API}/companies/{cid}/purchases",
            json={
                "item": "TEST_OverpayCreate",
                "vendor_name": "TEST_OverpayVendor",
                "quantity": 1,
                "unit_price": 100,
                "amount_paid": 500,
                "date": date.today().isoformat(),
            },
            headers=h,
        )
        assert r.status_code == 400
        assert "exceed" in r.json().get("detail", "").lower()

    def test_put_purchase_overpay_400(self, s, h, purchase):
        pid = purchase["id"]  # total 200
        r = s.put(f"{API}/purchases/{pid}", json={"amount_paid": 500.0}, headers=h)
        assert r.status_code == 400
        assert "exceed" in r.json().get("detail", "").lower()
