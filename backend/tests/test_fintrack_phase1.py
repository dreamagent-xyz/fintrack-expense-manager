"""FinTrack Pro Phase 1 backend tests."""
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    # fallback to frontend .env parse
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
def auth_headers(demo_token):
    return {"Authorization": f"Bearer {demo_token}"}


# --------- Meta ---------
def test_openapi_public(s):
    r = s.get(f"{API}/openapi.json")
    assert r.status_code == 200
    j = r.json()
    assert "openapi" in j and "paths" in j


# --------- Auth ---------
def test_login_success(s):
    r = s.post(f"{API}/auth/login", json={"username": DEMO_USER, "password": DEMO_PASS})
    assert r.status_code == 200
    j = r.json()
    assert "access_token" in j and j["user"]["username"] == "demo"


def test_login_wrong_password(s):
    r = s.post(f"{API}/auth/login", json={"username": DEMO_USER, "password": "wrong"})
    assert r.status_code == 401
    assert isinstance(r.json()["detail"], str)


def test_signup_and_duplicate(s):
    uname = f"testuser_{uuid.uuid4().hex[:8]}"
    payload = {
        "username": uname,
        "full_name": "Test User",
        "password": "Passw0rd!",
        "security_question": "What is your favorite color?",
        "security_answer": "green",
    }
    r = s.post(f"{API}/auth/signup", json=payload)
    assert r.status_code == 201, r.text
    assert "access_token" in r.json()

    r2 = s.post(f"{API}/auth/signup", json=payload)
    assert r2.status_code == 409


def test_security_question(s):
    r = s.get(f"{API}/auth/security-question", params={"username": "demo"})
    assert r.status_code == 200
    assert r.json()["security_question"] == "What is your favorite color?"

    r2 = s.get(f"{API}/auth/security-question", params={"username": "nosuch_user_xyz"})
    assert r2.status_code == 404


def test_reset_password_flow(s):
    # Reset to NewDemo@123
    r = s.post(
        f"{API}/auth/reset-password",
        json={"username": "demo", "security_answer": "BLUE", "new_password": "NewDemo@123"},
    )
    assert r.status_code == 200, r.text
    assert "access_token" in r.json()

    # Login with new password
    r2 = s.post(f"{API}/auth/login", json={"username": "demo", "password": "NewDemo@123"})
    assert r2.status_code == 200

    # Reset back to Demo@123
    r3 = s.post(
        f"{API}/auth/reset-password",
        json={"username": "demo", "security_answer": "blue", "new_password": "Demo@123"},
    )
    assert r3.status_code == 200

    # Login with original
    r4 = s.post(f"{API}/auth/login", json={"username": "demo", "password": "Demo@123"})
    assert r4.status_code == 200


def test_reset_wrong_answer(s):
    r = s.post(
        f"{API}/auth/reset-password",
        json={"username": "demo", "security_answer": "red", "new_password": "Demo@123"},
    )
    assert r.status_code == 401


def test_me_requires_auth(s, demo_token):
    r = s.get(f"{API}/auth/me")
    assert r.status_code == 401
    r2 = s.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {demo_token}"})
    assert r2.status_code == 200
    assert r2.json()["username"] == "demo"


# --------- Companies ---------
def test_list_companies_seeded(s, auth_headers):
    r = s.get(f"{API}/companies", headers=auth_headers)
    assert r.status_code == 200
    companies = r.json()
    assert len(companies) >= 2
    names = [c["name"] for c in companies]
    assert "Sharma Electronics" in names
    assert "BuildRight Constructions" in names


def test_company_crud(s, auth_headers):
    payload = {
        "name": "TEST_Co",
        "industry": "IT",
        "gstin": "07TESTGST01Z5",
        "logo_color": "indigo",
    }
    r = s.post(f"{API}/companies", json=payload, headers=auth_headers)
    assert r.status_code == 201, r.text
    cid = r.json()["id"]

    g = s.get(f"{API}/companies/{cid}", headers=auth_headers)
    assert g.status_code == 200
    assert g.json()["name"] == "TEST_Co"

    u = s.put(f"{API}/companies/{cid}", json={"industry": "Services"}, headers=auth_headers)
    assert u.status_code == 200
    assert u.json()["industry"] == "Services"

    d = s.delete(f"{API}/companies/{cid}", headers=auth_headers)
    assert d.status_code == 200

    g2 = s.get(f"{API}/companies/{cid}", headers=auth_headers)
    assert g2.status_code == 404


def test_user_isolation(s, auth_headers):
    # create second user
    uname = f"iso_{uuid.uuid4().hex[:8]}"
    r = s.post(f"{API}/auth/signup", json={
        "username": uname, "full_name": "Iso User", "password": "Passw0rd!",
        "security_question": "What is your favorite color?", "security_answer": "red",
    })
    assert r.status_code == 201
    tok2 = r.json()["access_token"]
    h2 = {"Authorization": f"Bearer {tok2}"}

    r = s.post(f"{API}/companies", json={"name": "TEST_IsoCo", "industry": "IT"}, headers=h2)
    assert r.status_code == 201
    iso_id = r.json()["id"]

    demo_list = s.get(f"{API}/companies", headers=auth_headers).json()
    assert iso_id not in [c["id"] for c in demo_list]

    other_list = s.get(f"{API}/companies", headers=h2).json()
    # user_id is intentionally stripped from responses (F-23); check by name only.
    assert all(c["name"].startswith("TEST_Iso") for c in other_list)
    assert len(other_list) == 1

    # cleanup
    s.delete(f"{API}/companies/{iso_id}", headers=h2)


# --------- Dashboard ---------
def test_dashboard_summary(s, auth_headers):
    r = s.get(f"{API}/dashboard/summary", headers=auth_headers)
    assert r.status_code == 200
    j = r.json()
    companies = s.get(f"{API}/companies", headers=auth_headers).json()
    assert j["total_companies"] == len(companies)
    assert j["total_expenses"] == 0.0
    assert j["total_income"] == 0.0
    assert j["net_profit"] == 0.0
    assert isinstance(j["recent_companies"], list)


# --------- Rate limit (LAST) ---------
@pytest.mark.order("last")
def test_rate_limit_reset_password(s):
    """Should eventually hit 429. Run last since it uses IP budget."""
    got_429 = False
    for _ in range(8):
        r = s.post(
            f"{API}/auth/reset-password",
            json={"username": "demo", "security_answer": "wrong", "new_password": "Whatever@123"},
        )
        if r.status_code == 429:
            got_429 = True
            break
        time.sleep(0.05)
    assert got_429, "Expected 429 after repeated wrong-answer resets"
