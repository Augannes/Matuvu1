# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller build definition for MATUVU (one-folder build: MATUVU.exe + _internal/).

Build:   pyinstaller --noconfirm --clean MATUVU.spec      (see BUILD_WINDOWS.bat)

Read-only assets are bundled inside _internal/. User data is NEVER written there:
it lives in %LOCALAPPDATA%\\MATUVU (or MATUVU_DATA next to the exe in --portable mode).
"""
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = Path(SPECPATH)
DIST = ROOT / "frontend" / "dist"
if not (DIST / "index.html").exists():
    raise SystemExit("frontend/dist is missing: run `npm run build` in frontend/ first.")

datas = [
    (str(DIST), "frontend_dist"),
    (str(ROOT / "resources" / "fonts"), "resources/fonts"),
    (str(ROOT / "resources" / "images"), "resources/images"),
    (str(ROOT / "resources" / "translations"), "resources/translations"),
    (str(ROOT / "backend" / "migrations" / "env.py"), "backend/migrations"),
    (str(ROOT / "backend" / "migrations" / "alembic.ini"), "backend/migrations"),
    (str(ROOT / "backend" / "migrations" / "script.py.mako"), "backend/migrations"),
]
# Migration scripts only (never __pycache__, which pytest may have generated next to them)
datas += [(str(f), "backend/migrations/versions") for f in sorted((ROOT / "backend" / "migrations" / "versions").glob("*.py"))]
datas += collect_data_files("reportlab")
datas += collect_data_files("alembic", includes=["**/*.mako", "**/*.pyi"])

hiddenimports = (
    collect_submodules("backend.app")
    + collect_submodules("uvicorn")
    + collect_submodules("alembic", filter=lambda n: not n.startswith("alembic.testing"))
    + collect_submodules("email_validator")
    + collect_submodules("reportlab.graphics.barcode")
    + ["argon2", "argon2._password_hasher", "_cffi_backend", "multipart", "python_multipart",
       "sqlalchemy.dialects.sqlite", "logging.config"]
)

a = Analysis(
    ["launcher.py"],
    pathex=[str(ROOT)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["tkinter", "pytest", "httpx", "uvloop", "watchfiles", "IPython", "matplotlib", "numpy",
              "backend.migrations.__pycache__"],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="MATUVU",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,  # the console shows the status banner; closing it (or Ctrl+C) stops the server
    disable_windowed_traceback=False,
    icon=str(ROOT / "resources" / "images" / "matuvu.ico"),
    version=str(ROOT / "packaging" / "version_info.txt") if sys.platform.startswith("win") else None,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="MATUVU",
)
