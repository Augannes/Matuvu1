"""Versioned schema migrations (Alembic) run automatically at start-up."""
from __future__ import annotations

import logging

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory

from ..config import migrations_dir, runtime
from .session import get_engine

log = logging.getLogger("matuvu.migrate")


def _config() -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(migrations_dir()))
    cfg.set_main_option("sqlalchemy.url", runtime.require_paths().db_url)
    return cfg


def head_revision() -> str:
    return ScriptDirectory.from_config(_config()).get_current_head() or ""


def current_revision() -> str | None:
    with get_engine().connect() as conn:
        return MigrationContext.configure(conn).get_current_revision()


def status() -> dict:
    cur = current_revision()
    head = head_revision()
    return {"current": cur, "head": head, "up_to_date": cur == head}


def upgrade(backup_before: bool = True) -> dict:
    """Bring the database to the latest schema. Takes a backup first when an existing DB changes."""
    paths = runtime.require_paths()
    existed = paths.db_file.exists() and paths.db_file.stat().st_size > 0
    st = status()
    if st["up_to_date"]:
        return {**st, "migrated": False, "backup": None}
    backup = None
    if existed and st["current"] is not None and backup_before:
        from ..services.backups import create_backup

        backup = create_backup("pre-migration")["name"]
        log.info("pre-migration backup: %s", backup)
    with get_engine().begin() as conn:
        cfg = _config()
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")
    return {**status(), "migrated": True, "backup": backup}
