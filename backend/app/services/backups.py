"""Consistent backups of the SQLite database and associated files.

* The database is copied with SQLite's online backup API (``Connection.backup``),
  which produces a transactionally consistent snapshot even while the app runs
  (never a raw file copy of an active WAL database).
* The archive (.zip) contains ``database/matuvu.db``, ``uploads/``, ``documents/``
  and a ``manifest.json`` with SHA-256 checksums for integrity verification.
"""
from __future__ import annotations

import hashlib
import json
import logging
import shutil
import sqlite3
import tempfile
import threading
import zipfile
from datetime import datetime, timedelta
from pathlib import Path

from ..config import runtime
from ..version import VERSION
from .errors import BusinessError

log = logging.getLogger("matuvu.backup")
maintenance = threading.Event()  # set while a restore is in progress
_lock = threading.Lock()
SAFE_PREFIXES = ("database/", "uploads/", "documents/")


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _snapshot_db(src: Path, dest: Path) -> str:
    s = sqlite3.connect(str(src), timeout=30)
    d = sqlite3.connect(str(dest))
    try:
        s.backup(d)
        d.execute("PRAGMA journal_mode=DELETE")
        result = d.execute("PRAGMA integrity_check").fetchone()[0]
        try:
            rev = d.execute("SELECT version_num FROM alembic_version").fetchone()
            rev = rev[0] if rev else None
        except sqlite3.Error:
            rev = None
    finally:
        d.close()
        s.close()
    if result != "ok":
        raise BusinessError("backup.integrity_failed")
    return rev or ""


def create_backup(reason: str = "manual") -> dict:
    paths = runtime.require_paths()
    if not paths.db_file.exists():
        raise BusinessError("backup.no_database")
    with _lock:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")[:-3]
        name = f"matuvu-backup-{stamp}-{reason}.zip"
        target = paths.backups / name
        tmp_zip = target.with_suffix(".partial")
        with tempfile.TemporaryDirectory() as td:
            snap = Path(td) / "matuvu.db"
            revision = _snapshot_db(paths.db_file, snap)
            files: dict[str, str] = {"database/matuvu.db": _sha256(snap)}
            with zipfile.ZipFile(tmp_zip, "w", compression=zipfile.ZIP_DEFLATED) as z:
                z.write(snap, "database/matuvu.db")
                for folder, prefix in ((paths.uploads, "uploads"), (paths.documents, "documents")):
                    for f in sorted(folder.rglob("*")):
                        if f.is_file():
                            arc = f"{prefix}/{f.relative_to(folder).as_posix()}"
                            z.write(f, arc)
                            files[arc] = _sha256(f)
                manifest = {"app": "MATUVU", "version": VERSION, "created_at": datetime.now().isoformat(timespec="seconds"),
                            "reason": reason, "db_revision": revision, "files": files}
                z.writestr("manifest.json", json.dumps(manifest, indent=2))
        tmp_zip.replace(target)
    log.info("backup created: %s", target)
    _apply_retention()
    return describe(target)


def describe(path: Path) -> dict:
    info = {"name": path.name, "size": path.stat().st_size,
            "created_at": datetime.fromtimestamp(path.stat().st_mtime).isoformat(timespec="seconds"),
            "reason": "unknown", "version": None, "files": 0, "valid": None}
    try:
        with zipfile.ZipFile(path) as z:
            mf = json.loads(z.read("manifest.json"))
        info.update(reason=mf.get("reason"), version=mf.get("version"), files=len(mf.get("files", {})),
                    created_at=mf.get("created_at", info["created_at"]))
    except (zipfile.BadZipFile, KeyError, ValueError):
        info["valid"] = False
    return info


def list_backups() -> list[dict]:
    paths = runtime.require_paths()
    return [describe(p) for p in sorted(paths.backups.glob("*.zip"), key=lambda p: p.stat().st_mtime, reverse=True)]


def backup_file(name: str) -> Path:
    if "/" in name or "\\" in name or not name.endswith(".zip"):
        raise BusinessError("backup.not_found", status=404)
    p = runtime.require_paths().backups / name
    if not p.exists():
        raise BusinessError("backup.not_found", status=404)
    return p


def verify(path: Path) -> dict:
    """Check archive structure, checksums and SQLite integrity. Returns the manifest."""
    try:
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
            if "manifest.json" not in names or "database/matuvu.db" not in names:
                raise BusinessError("backup.invalid_archive")
            mf = json.loads(z.read("manifest.json"))
            if mf.get("app") != "MATUVU":
                raise BusinessError("backup.invalid_archive")
            for n in names:
                if n != "manifest.json" and (not n.startswith(SAFE_PREFIXES) or ".." in n or n.startswith("/")):
                    raise BusinessError("backup.unsafe_entry")
            for arc, digest in mf.get("files", {}).items():
                if hashlib.sha256(z.read(arc)).hexdigest() != digest:
                    raise BusinessError("backup.checksum_mismatch")
            with tempfile.TemporaryDirectory() as td:
                db = Path(td) / "check.db"
                db.write_bytes(z.read("database/matuvu.db"))
                conn = sqlite3.connect(str(db))
                try:
                    if conn.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                        raise BusinessError("backup.integrity_failed")
                finally:
                    conn.close()
    except zipfile.BadZipFile as exc:
        raise BusinessError("backup.invalid_archive") from exc
    return mf


def import_backup(data: bytes, original_name: str) -> dict:
    paths = runtime.require_paths()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = paths.backups / f"matuvu-backup-{stamp}-imported.zip"
    tmp = target.with_suffix(".partial")
    tmp.write_bytes(data)
    try:
        verify(tmp)
    except BusinessError:
        tmp.unlink(missing_ok=True)
        raise
    tmp.replace(target)
    log.info("backup imported from %s", original_name)
    return describe(target)


def restore(name: str) -> dict:
    """Replace current data with a backup. A safety backup is always taken first."""
    from ..database import session as dbs
    from ..database.migrate import upgrade

    src = backup_file(name)
    verify(src)
    safety = create_backup("pre-restore")
    paths = runtime.require_paths()
    maintenance.set()
    try:
        dbs.dispose_engine()
        with zipfile.ZipFile(src) as z, tempfile.TemporaryDirectory() as td:
            z.extractall(td)
            root = Path(td)
            for suffix in ("-wal", "-shm"):
                Path(str(paths.db_file) + suffix).unlink(missing_ok=True)
            shutil.copyfile(root / "database" / "matuvu.db", str(paths.db_file) + ".restoring")
            Path(str(paths.db_file) + ".restoring").replace(paths.db_file)
            for folder, prefix in ((paths.uploads, "uploads"), (paths.documents, "documents")):
                shutil.rmtree(folder, ignore_errors=True)
                if (root / prefix).exists():
                    shutil.copytree(root / prefix, folder)
                else:
                    folder.mkdir(parents=True, exist_ok=True)
        upgrade(backup_before=False)
    finally:
        maintenance.clear()
    log.warning("database restored from %s (safety backup %s)", name, safety["name"])
    return {"restored": name, "safety_backup": safety["name"]}


def delete_backup(name: str) -> None:
    backup_file(name).unlink()


def _retention() -> int:
    from ..database.session import db_session
    from . import settings_service

    try:
        with db_session() as db:
            return max(1, int(settings_service.get(db, "backup").get("retention") or runtime.settings.backup_retention))
    except Exception:
        return runtime.settings.backup_retention


def _apply_retention() -> None:
    """Keep the N most recent automatic backups (manual and imported ones are kept)."""
    keep = _retention()
    paths = runtime.require_paths()
    autos = sorted((p for p in paths.backups.glob("*.zip") if p.stem.endswith(("-auto", "-pre-migration", "-pre-restore"))),
                   key=lambda p: p.stat().st_mtime, reverse=True)
    for p in autos[keep:]:
        p.unlink(missing_ok=True)


# --------------------------------------------------------------------------- daily automatic backup
class AutoBackup(threading.Thread):
    def __init__(self, interval_seconds: int = 3600):
        super().__init__(name="matuvu-autobackup", daemon=True)
        self.interval = interval_seconds
        self.stop_event = threading.Event()

    def run(self) -> None:  # pragma: no cover - timing based
        self.stop_event.wait(60)
        while not self.stop_event.is_set():
            try:
                self.tick()
            except Exception:
                log.exception("automatic backup failed")
            self.stop_event.wait(self.interval)

    @staticmethod
    def tick() -> dict | None:
        from ..database.session import db_session
        from . import settings_service

        with db_session() as db:
            cfg = settings_service.get(db, "backup")
            if not cfg.get("auto", True) or not settings_service.is_setup_complete(db):
                return None
            last = cfg.get("last_auto")
            if last and datetime.fromisoformat(last) > datetime.now() - timedelta(hours=24):
                return None
        info = create_backup("auto")
        with db_session() as db:
            settings_service.put(db, "backup", {"last_auto": datetime.now().isoformat(timespec="seconds")})
        return info
