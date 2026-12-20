"""Persistence, migrations, backups/restore, demo data isolation, notifications outbox, contact/public forms."""
import io
import json
import zipfile

from fastapi.testclient import TestClient

from conftest import ADMIN_EMAIL, ADMIN_PASSWORD, Api, make_order


def test_data_persists_after_restart(home, admin, new_client):
    from backend.app.database.session import dispose_engine
    from backend.app.main import create_app

    new_client(name="Persistant")
    dispose_engine()  # simulate stopping the application
    app2 = create_app()
    with TestClient(app2, base_url="http://127.0.0.1:8080") as c:
        api = Api(c)
        api.ok("post", "/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        names = [x["full_name"] for x in api.ok("get", "/api/admin/clients")["items"]]
    assert "Persistant" in names
    assert (home / "data" / "matuvu.db").exists()


def test_migrations_at_head_and_idempotent(app):
    from backend.app.database import migrate

    st = migrate.status()
    assert st["current"] == st["head"]
    migrate.upgrade(backup_before=False)  # running again is harmless
    assert migrate.status()["current"] == st["head"]


def test_backup_verify_restore_cycle(admin, new_client):
    new_client(name="Avant sauvegarde")
    b = admin.ok("post", "/api/admin/backups", status=201)
    assert admin.ok("post", f"/api/admin/backups/{b['name']}/verify")
    with zipfile.ZipFile(io.BytesIO(admin.get(f"/api/admin/backups/{b['name']}/download").content)) as z:
        mf = json.loads(z.read("manifest.json"))
        assert mf["app"] == "MATUVU" and "database/matuvu.db" in mf["files"]

    new_client(name="Après sauvegarde")
    r = admin.post("/api/admin/backups/restore", json={"name": b["name"], "confirmation": "oui"})
    assert r.status_code == 400 and r.json()["detail"] == "backup.confirmation_required"
    out = admin.ok("post", "/api/admin/backups/restore", json={"name": b["name"], "confirmation": "RESTAURER"})
    assert "pre-restore" in out["safety_backup"]

    admin.ok("post", "/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    names = [x["full_name"] for x in admin.ok("get", "/api/admin/clients")["items"]]
    assert "Avant sauvegarde" in names and "Après sauvegarde" not in names
    assert any(x["name"] == out["safety_backup"] for x in admin.ok("get", "/api/admin/backups"))


def test_import_rejects_tampered_or_unsafe_archives(admin):
    b = admin.ok("post", "/api/admin/backups", status=201)
    raw = admin.get(f"/api/admin/backups/{b['name']}/download").content

    src = zipfile.ZipFile(io.BytesIO(raw))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for n in src.namelist():
            data = src.read(n)
            z.writestr(n, data + b"x" if n == "database/matuvu.db" else data)
    r = admin.post("/api/admin/backups/import", files={"file": ("x.zip", buf.getvalue(), "application/zip")})
    assert r.status_code == 400 and r.json()["detail"] == "backup.checksum_mismatch"

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for n in src.namelist():
            z.writestr(n, src.read(n))
        z.writestr("../evil.txt", "x")
    r = admin.post("/api/admin/backups/import", files={"file": ("x.zip", buf.getvalue(), "application/zip")})
    assert r.status_code == 400 and r.json()["detail"] == "backup.unsafe_entry"

    r = admin.post("/api/admin/backups/import", files={"file": ("x.zip", b"not a zip", "application/zip")})
    assert r.status_code == 400
    ok = admin.post("/api/admin/backups/import", files={"file": ("good.zip", raw, "application/zip")})
    assert ok.status_code in (200, 201), ok.text


def test_demo_data_load_and_delete_keeps_real_data(admin, new_client):
    real = new_client(name="Client réel")
    make_order(admin, real["id"])
    admin.ok("post", "/api/admin/settings/demo", status=(200, 201))
    clients = admin.ok("get", "/api/admin/clients?page_size=200")["items"]
    assert any(c["is_demo"] for c in clients)
    admin.ok("delete", "/api/admin/settings/demo")
    clients = admin.ok("get", "/api/admin/clients?page_size=200")["items"]
    assert [c["full_name"] for c in clients] == ["Client réel"]
    assert admin.ok("get", "/api/admin/orders")["total"] == 1


def test_payment_queues_notification_without_sending(admin, new_client):
    c = new_client()
    _, o = make_order(admin, c["id"])
    admin.ok("post", "/api/admin/payments", json={"client_id": c["id"], "order_id": o["id"], "amount_cents": 1000,
                                                  "method": "cash"}, status=201)
    notes = admin.ok("get", "/api/admin/notifications?status=pending")["items"]
    assert notes and all(n["status"] == "pending" for n in notes)
    n = notes[0]
    assert "wa.me" in (n.get("whatsapp_link") or n.get("link") or json.dumps(n))
    admin.ok("post", f"/api/admin/notifications/{n['id']}/sent")


def test_public_forms_store_data(admin, anon):
    anon.ok("post", "/api/contact", json={"name": "Jean", "phone": "+509 3000 1111", "subject": "Question",
                                          "message": "Bonjour MATUVU"}, status=201)
    req = anon.ok("post", "/api/requests", json={"full_name": "Paul", "phone": "+509 3222 4444", "title": "Chaussures"},
                  status=201)
    assert req["number"].startswith("DEM-")
    assert admin.ok("get", "/api/admin/messages")["total"] == 1
    reqs = admin.ok("get", "/api/admin/requests")["items"]
    assert reqs[0]["title"] == "Chaussures" and reqs[0]["channel"] == "web"
    est = anon.ok("post", "/api/estimate", json={"price_usd_cents": 5000, "weight_lb_x100": 150})
    assert est["total_cents"] == 847_750


def test_audit_log_records_sensitive_actions(admin, new_client):
    new_client()
    admin.ok("post", "/api/admin/backups", status=201)
    actions = {a["action"] for a in admin.ok("get", "/api/admin/audit?page_size=200")["items"]}
    assert {"setup.complete", "backup.create"} & actions
    assert any(a.startswith("client.") for a in actions)
