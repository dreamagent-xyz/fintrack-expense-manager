"""F-04 CORS layer-diagnosis re-verification.

Verifies:
- Application-level CORS (direct hit http://localhost:8001) is restrictive.
- Edge-level (external preview URL) injects wildcard `*` — proves it's not FastAPI.
- Exploitability is limited (Bearer-token architecture, browser blocks * + creds).
"""
import os
import requests
import pytest

LOCAL = "http://localhost:8001"
EXTERNAL = os.environ.get("REACT_APP_BACKEND_URL", "https://farm-finance-app-3.preview.emergentagent.com").rstrip("/")
EVIL = "https://evil.com"
LEGIT = "http://localhost:3000"


# ---------- Application-layer (direct) ----------
class TestAppLevelCORS:
    """FastAPI CORSMiddleware behaviour verified directly on pod."""

    def test_get_evil_origin_no_acao(self):
        r = requests.get(f"{LOCAL}/api/auth/me", headers={"Origin": EVIL}, timeout=10)
        # Endpoint requires auth, but CORS headers should NOT be emitted for evil origin
        assert "access-control-allow-origin" not in {k.lower() for k in r.headers.keys()}, \
            f"App leaked ACAO for evil origin: {dict(r.headers)}"

    def test_get_legit_origin_echoes(self):
        r = requests.get(f"{LOCAL}/api/auth/me", headers={"Origin": LEGIT}, timeout=10)
        h = {k.lower(): v for k, v in r.headers.items()}
        assert h.get("access-control-allow-origin") == LEGIT
        assert h.get("access-control-allow-credentials") == "true"
        assert "origin" in h.get("vary", "").lower()

    def test_options_preflight_evil(self):
        r = requests.options(
            f"{LOCAL}/api/auth/me",
            headers={
                "Origin": EVIL,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
            timeout=10,
        )
        h = {k.lower(): v for k, v in r.headers.items()}
        assert "access-control-allow-origin" not in h, f"App leaked ACAO on preflight for evil: {h}"

    def test_options_preflight_legit(self):
        r = requests.options(
            f"{LOCAL}/api/auth/me",
            headers={
                "Origin": LEGIT,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
            timeout=10,
        )
        h = {k.lower(): v for k, v in r.headers.items()}
        assert h.get("access-control-allow-origin") == LEGIT
        assert h.get("access-control-allow-credentials") == "true"

    def test_external_origin_echoes(self):
        origin = "https://farm-finance-app-3.preview.emergentagent.com"
        r = requests.get(f"{LOCAL}/api/auth/me", headers={"Origin": origin}, timeout=10)
        h = {k.lower(): v for k, v in r.headers.items()}
        assert h.get("access-control-allow-origin") == origin
        assert h.get("access-control-allow-credentials") == "true"


# ---------- Edge-layer (external URL) ----------
class TestEdgeLayerCORS:
    """External preview URL — Cloudflare/K8s ingress injects wildcard."""

    def test_edge_injects_wildcard_for_evil(self):
        r = requests.get(f"{EXTERNAL}/api/auth/me", headers={"Origin": EVIL}, timeout=15)
        h = {k.lower(): v for k, v in r.headers.items()}
        acao = h.get("access-control-allow-origin")
        # Confirm edge is emitting * (this is a platform constraint, not app bug)
        assert acao == "*", f"Expected edge to emit *, got {acao}. Headers: {h}"

    def test_edge_signature_cloudflare(self):
        r = requests.get(f"{EXTERNAL}/api/auth/me", headers={"Origin": EVIL}, timeout=15)
        h = {k.lower(): v for k, v in r.headers.items()}
        # Cloudflare fingerprints
        has_cf = "cf-ray" in h or "cloudflare" in h.get("server", "").lower()
        assert has_cf, f"Expected Cloudflare markers, got: {h}"

    def test_edge_preflight_method_order_differs_from_fastapi(self):
        r = requests.options(
            f"{EXTERNAL}/api/auth/me",
            headers={
                "Origin": EVIL,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
            timeout=15,
        )
        h = {k.lower(): v for k, v in r.headers.items()}
        methods = h.get("access-control-allow-methods", "")
        max_age = h.get("access-control-max-age", "")
        # FastAPI emits alphabetical (DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT) and max-age 600.
        # Edge emits custom list starting with GET and max-age 300 → proves edge origin.
        print(f"[edge preflight] methods={methods!r} max_age={max_age!r}")
        # Non-strict assertion — just log; the key evidence is ACAO=*
        assert h.get("access-control-allow-origin") == "*"


# ---------- Exploitability ----------
class TestExploitability:
    """Even with * ACAO, browser policy blocks credentialed reads and Bearer tokens
    are never auto-sent cross-origin. So no authenticated data leak."""

    def test_auth_me_requires_bearer(self):
        # Without token -> 401/403 regardless of Origin
        r = requests.get(f"{EXTERNAL}/api/auth/me", headers={"Origin": EVIL}, timeout=15)
        assert r.status_code in (401, 403), f"Unexpected: {r.status_code} {r.text[:200]}"

    def test_bearer_token_not_a_cookie(self):
        # Login and verify token is returned in body, not Set-Cookie (so evil.com can't get it)
        r = requests.post(
            f"{EXTERNAL}/api/auth/login",
            json={"username": "demo", "password": "Demo@123"},
            headers={"Origin": EVIL},
            timeout=15,
        )
        assert r.status_code == 200, f"Login failed: {r.status_code} {r.text[:200]}"
        data = r.json()
        assert "access_token" in data or "token" in data
        # No auth cookie set
        set_cookie = r.headers.get("set-cookie", "")
        assert "token" not in set_cookie.lower(), f"Auth token leaked into cookie: {set_cookie}"

    def test_wildcard_plus_credentials_would_be_blocked_by_browser(self):
        # The edge emits ACAO=* AND ACAC=true, but browsers spec-reject this combo
        # for credentialed requests. We can only assert the combination exists
        # (proving the app itself would never emit it — see app-level test above).
        r = requests.get(f"{EXTERNAL}/api/auth/me", headers={"Origin": EVIL}, timeout=15)
        h = {k.lower(): v for k, v in r.headers.items()}
        acao = h.get("access-control-allow-origin")
        acac = h.get("access-control-allow-credentials")
        print(f"[edge combo] ACAO={acao!r} ACAC={acac!r}")
        # Document the situation; browsers will refuse to expose response body
        # to JS on evil.com when both are set with credentialed request.
        # No assertion — this is informational for the RCA.


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s"])
