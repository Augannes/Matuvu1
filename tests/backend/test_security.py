"""Authentication, CSRF, origin check, lockout, roles/permissions, data isolation, uploads."""
from fastapi.testclient import TestClient

from conftest import ADMIN_EMAIL, ADMIN_PASSWORD, SETUP_BODY, Api, make_order

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")


def login(app, email, password) -> Api:
    c = TestClient(app, base_url="http://127.0.0.1:8080")
    api = Api(c)
    api.ok("post", "/api/auth/login", json={"email": email, "password": password})
    return api


def test_setup_once_and_no_default_admin(anon):
    meta = anon.ok("get", "/api/meta")
    assert meta["setup_complete"] is False
    r = anon.post("/api/auth/login", json={"email": "admin@matuvu.ht", "password": "admin"})
    assert r.status_code == 401
    me = anon.ok("post", "/api/setup", json=SETUP_BODY, status=201)
    assert me["authenticated"] and me["is_staff"]
    r = anon.post("/api/setup", json=SETUP_BODY)
    assert r.status_code == 409 and r.json()["detail"] == "setup.already_done"


def test_weak_password_rejected_at_setup(anon):
    body = {**SETUP_BODY, "admin": {**SETUP_BODY["admin"], "password": "123"}}
    assert anon.post("/api/setup", json=body).status_code == 400


def test_password_stored_as_argon2id(admin):
    from backend.app.database.session import db_session
    from backend.app.models.core import User
    from sqlalchemy import select

    with db_session() as db:
        h = db.execute(select(User.password_hash).where(User.email == ADMIN_EMAIL)).scalar_one()
    assert h.startswith("$argon2id$") and ADMIN_PASSWORD not in h


def test_csrf_required_for_writes(admin):
    r = admin.c.post("/api/admin/clients", json={"full_name": "Sans CSRF"})
    assert r.status_code == 403 and r.json()["detail"] == "csrf.invalid"
    r = admin.c.post("/api/admin/clients", json={"full_name": "Mauvais"}, headers={"X-CSRF-Token": "x"})
    assert r.status_code == 403


def test_foreign_origin_rejected(admin):
    r = admin.post("/api/admin/clients", json={"full_name": "Origine"}, headers={"Origin": "http://evil.example"})
    assert r.status_code == 403 and r.json()["detail"] == "origin.forbidden"
    r = admin.post("/api/admin/clients", json={"full_name": "Origine ok"}, headers={"Origin": "http://127.0.0.1:8080"})
    assert r.status_code == 201


def test_session_cookie_is_httponly_and_security_headers(anon):
    r = anon.post("/api/setup", json=SETUP_BODY)
    cookie = [v for k, v in r.headers.multi_items() if k.lower() == "set-cookie" and v.startswith("matuvu_session=")][0]
    assert "httponly" in cookie.lower() and "samesite=lax" in cookie.lower()
    h = anon.get("/api/meta").headers
    assert h["x-frame-options"] == "DENY" and "default-src 'self'" in h["content-security-policy"]


def test_lockout_after_five_failures(app, admin):
    c = Api(TestClient(app, base_url="http://127.0.0.1:8080"))
    for _ in range(5):
        assert c.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": "faux"}).status_code == 401
    r = c.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 423 and r.json()["detail"] == "auth.locked"


def test_logout_invalidates_session(admin):
    admin.ok("post", "/api/auth/logout")
    assert admin.get("/api/admin/dashboard").status_code == 401


def _staff(app, admin, role_code, email):
    roles = admin.ok("get", "/api/admin/roles")
    rid = next(r["id"] for r in roles["roles"] if r["code"] == role_code)
    admin.ok("post", "/api/admin/users", json={"email": email, "full_name": "Agent Test", "role_id": rid,
                                               "password": "Agent-Password-2026"}, status=201)
    return login(app, email, "Agent-Password-2026")


def test_role_permissions_enforced(app, admin, new_client):
    c = new_client()
    logi = _staff(app, admin, "logistics", "logi@matuvu-test.ht")
    assert logi.get("/api/admin/parcels").status_code == 200
    r = logi.get("/api/admin/payments")
    assert r.status_code == 403 and r.json()["detail"].startswith("perm.missing")
    assert logi.post("/api/admin/payments", json={"client_id": c["id"], "amount_cents": 100, "method": "cash"}).status_code == 403
    assert logi.get("/api/admin/backups").status_code == 403
    acc = _staff(app, admin, "accountant", "compta@matuvu-test.ht")
    assert acc.get("/api/admin/reports/financial").status_code == 200
    assert acc.get("/api/admin/users").status_code == 403


def test_client_cannot_reach_admin_and_sees_only_own_data(app, admin, new_client, anon):
    other = new_client(name="Autre Client")
    make_order(admin, other["id"])
    me = anon.ok("post", "/api/auth/register", json={"full_name": "Client Web", "email": "web@matuvu-test.ht",
                                                     "phone": "+509 3444 5555", "password": "Client-Password-2026"},
                 status=(200, 201))
    assert me["is_staff"] is False
    assert anon.get("/api/admin/clients").status_code == 403
    mine = anon.ok("get", "/api/client/orders")
    assert (mine["items"] if isinstance(mine, dict) else mine) == []
    # declaring a payment on someone else's order is refused
    other_order = admin.ok("get", "/api/admin/orders")["items"][0]
    r = anon.post("/api/client/payments", json={"order_id": other_order["id"], "amount_cents": 100, "method": "moncash",
                                                "reference": "MC-999"})
    assert r.status_code in (403, 404)


def test_upload_type_checked_by_content(admin):
    ok = admin.post("/api/admin/uploads?purpose=product", files={"file": ("photo.png", PNG, "image/png")})
    assert ok.status_code == 201, ok.text
    fake = admin.post("/api/admin/uploads?purpose=product", files={"file": ("virus.png", b"MZ\x90\x00 not an image", "image/png")})
    assert fake.status_code == 415
    empty = admin.post("/api/admin/uploads?purpose=product", files={"file": ("e.png", b"", "image/png")})
    assert empty.status_code == 400
