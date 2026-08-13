"""F-22 laser-focused re-verify: empty body PATCH on far-future installment."""
import os
from datetime import date, timedelta
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/") or "http://localhost:8001"


def _login():
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"username": "demo", "password": "Demo@123"},
        timeout=15,
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _pick_far_future_installment(headers):
    # Find HDFC Bank Term Loan or any Taken/Reducing 24m loan.
    companies = requests.get(f"{BASE_URL}/api/companies", headers=headers, timeout=15).json()
    for c in companies:
        loans = requests.get(
            f"{BASE_URL}/api/companies/{c['id']}/loans", headers=headers, timeout=15
        ).json()
        for loan in loans:
            detail = requests.get(
                f"{BASE_URL}/api/loans/{loan['id']}/detail", headers=headers, timeout=15
            ).json()
            cutoff = date.today() + timedelta(days=31)
            for inst in detail["installments"]:
                if inst["status"] == "Pending" and date.fromisoformat(inst["due_date"]) > cutoff:
                    return loan, inst
    return None, None


def test_f22_empty_body_far_future():
    token = _login()
    headers = {"Authorization": f"Bearer {token}"}
    loan, inst = _pick_far_future_installment(headers)
    assert inst is not None, "No far-future Pending installment found in demo data"
    print(f"Testing installment #{inst['installment_number']} due {inst['due_date']} (loan {loan['party_name']})")

    # Empty body PATCH
    r = requests.patch(
        f"{BASE_URL}/api/loan-installments/{inst['id']}/pay",
        headers=headers,
        json={},
        timeout=15,
    )
    assert r.status_code == 200, f"Empty-body PATCH failed: {r.status_code} {r.text}"
    data = r.json()
    assert data["status"] == "Paid"
    assert data["paid_date"] == date.today().isoformat(), (
        f"paid_date should default to today ({date.today()}); got {data['paid_date']}"
    )

    # Restore: unpay
    r2 = requests.patch(
        f"{BASE_URL}/api/loan-installments/{inst['id']}/unpay",
        headers=headers,
        timeout=15,
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == "Pending"


def test_f22_no_body_at_all():
    """Also verify calling PATCH with NO json body works."""
    token = _login()
    headers = {"Authorization": f"Bearer {token}"}
    loan, inst = _pick_far_future_installment(headers)
    assert inst is not None
    r = requests.patch(
        f"{BASE_URL}/api/loan-installments/{inst['id']}/pay",
        headers=headers,
        timeout=15,
    )
    assert r.status_code == 200, f"No-body PATCH failed: {r.status_code} {r.text}"
    assert r.json()["paid_date"] == date.today().isoformat()
    # unpay
    requests.patch(
        f"{BASE_URL}/api/loan-installments/{inst['id']}/unpay",
        headers=headers,
        timeout=15,
    )
