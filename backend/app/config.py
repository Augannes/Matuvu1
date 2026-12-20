"""Runtime configuration: paths, local settings file and environment.

Executable files (bundle) and user data are strictly separated:

* bundle dir  -> code, compiled frontend, migrations, resources (read-only)
* data root   -> %LOCALAPPDATA%\\MATUVU (default) or <exe dir>\\MATUVU_DATA (portable)
"""
from __future__ import annotations

import json
import os
import sys
from dataclasses import dataclass, field, asdict
from pathlib import Path

DEFAULT_PORT = 8080
DEFAULT_HOST = "127.0.0.1"


def is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def bundle_dir() -> Path:
    """Directory containing bundled read-only assets."""
    if is_frozen():
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    return Path(__file__).resolve().parents[2]


def executable_dir() -> Path:
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return bundle_dir()


def resources_dir() -> Path:
    return bundle_dir() / "resources"


def migrations_dir() -> Path:
    return bundle_dir() / "backend" / "migrations"


def frontend_dist_dir() -> Path:
    if is_frozen():
        return bundle_dir() / "frontend_dist"
    return bundle_dir() / "frontend" / "dist"


def default_data_root() -> Path:
    env = os.environ.get("MATUVU_HOME")
    if env:
        return Path(env)
    if sys.platform.startswith("win"):
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / "MATUVU"
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "MATUVU"


def portable_data_root() -> Path:
    return executable_dir() / "MATUVU_DATA"


@dataclass
class LocalSettings:
    """Machine-level settings stored in config/settings.json (no secrets)."""

    port: int = DEFAULT_PORT
    host: str = DEFAULT_HOST
    open_browser: bool = True
    environment: str = "local"
    auto_backup: bool = True
    backup_retention: int = 14
    session_hours: int = 12

    @classmethod
    def load(cls, path: Path) -> "LocalSettings":
        if path.exists():
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                known = {k: v for k, v in raw.items() if k in cls.__dataclass_fields__}
                return cls(**known)
            except (ValueError, TypeError):
                pass
        return cls()

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(asdict(self), indent=2), encoding="utf-8")
        tmp.replace(path)


@dataclass
class Paths:
    root: Path
    data: Path = field(init=False)
    db_file: Path = field(init=False)
    backups: Path = field(init=False)
    uploads: Path = field(init=False)
    documents: Path = field(init=False)
    exports: Path = field(init=False)
    logs: Path = field(init=False)
    config: Path = field(init=False)
    settings_file: Path = field(init=False)

    def __post_init__(self) -> None:
        self.root = Path(self.root)
        self.data = self.root / "data"
        self.db_file = self.data / "matuvu.db"
        self.backups = self.root / "backups"
        self.uploads = self.root / "uploads"
        self.documents = self.root / "documents"
        self.exports = self.root / "exports"
        self.logs = self.root / "logs"
        self.config = self.root / "config"
        self.settings_file = self.config / "settings.json"

    def ensure(self) -> None:
        for p in (self.data, self.backups, self.uploads, self.documents, self.exports, self.logs, self.config):
            p.mkdir(parents=True, exist_ok=True)

    @property
    def db_url(self) -> str:
        return f"sqlite:///{self.db_file.as_posix()}"


class _Runtime:
    """Holds the active runtime configuration (set once by the launcher/app factory)."""

    paths: Paths | None = None
    settings: LocalSettings = LocalSettings()
    demo_mode: bool = False
    portable: bool = False

    def configure(self, root: Path, demo: bool = False, portable: bool = False) -> Paths:
        self.paths = Paths(root)
        self.paths.ensure()
        self.settings = LocalSettings.load(self.paths.settings_file)
        if not self.paths.settings_file.exists():
            self.settings.save(self.paths.settings_file)
        self.demo_mode = demo
        self.portable = portable
        return self.paths

    def require_paths(self) -> Paths:
        if self.paths is None:
            self.configure(default_data_root())
        assert self.paths is not None
        return self.paths


runtime = _Runtime()
