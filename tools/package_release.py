"""Build MATUVU distribution archives.

    python tools/package_release.py --windows dist/MATUVU     -> release/MATUVU-Windows-x64-v1.0.0.zip
    python tools/package_release.py --source                  -> release/MATUVU-Source-Code-v1.0.0.zip

Safety: the archives never contain databases, user data folders, virtual environments, logs,
secrets or caches. The build fails if such a file is found in the PyInstaller output.
"""
from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.app.version import VERSION  # noqa: E402

RELEASE = ROOT / "release"

FORBIDDEN = ["*.db", "*.db-wal", "*.db-shm", "*.sqlite", "*.sqlite3", "*.log", ".env", ".env.*", "*.pem", "*.key",
             "settings.json", "secrets*.json"]
FORBIDDEN_DIRS = {"MATUVU_DATA", "dev-data", "backups", "logs", "uploads", ".venv", "node_modules", "__pycache__",
                  ".pytest_cache", ".git"}

SOURCE_EXCLUDE_DIRS = FORBIDDEN_DIRS | {"dist", "build", "release", ".github_cache", ".mypy_cache", ".ruff_cache",
                                        "test-results-local", "playwright-report"}
SOURCE_EXCLUDE_FILES = FORBIDDEN + ["*.tsbuildinfo", "*.pyc", "*.zip", "*.exe", ".DS_Store", "Thumbs.db"]


def _forbidden(rel: Path) -> bool:
    if any(part in FORBIDDEN_DIRS for part in rel.parts[:-1]):
        return True
    return any(fnmatch.fnmatch(rel.name, pat) for pat in FORBIDDEN)


def python_licenses(target: Path) -> list[str]:
    """Copy license files of the bundled Python packages."""
    wanted = [line.split("==")[0].strip() for line in (ROOT / "backend" / "requirements.txt").read_text().splitlines()
              if line and not line.startswith("#")] + ["pyinstaller"]
    summary = []
    for name in wanted:
        try:
            dist = metadata.distribution(name)
        except metadata.PackageNotFoundError:
            continue
        lic = dist.metadata.get("License-Expression") or dist.metadata.get("License") or ""
        lic = lic.splitlines()[0][:80] if lic else "voir fichier"
        summary.append(f"{dist.metadata['Name']} {dist.version} — {lic}")
        for f in dist.files or []:
            fn = Path(str(f)).name.upper()
            if fn.startswith(("LICENSE", "LICENCE", "COPYING", "NOTICE")):
                src = Path(dist.locate_file(f))
                if src.is_file():
                    out = target / "python" / f"{dist.metadata['Name']}-{Path(str(f)).name}"
                    out.parent.mkdir(parents=True, exist_ok=True)
                    out.write_bytes(src.read_bytes())
    return summary


def js_licenses(target: Path) -> list[str]:
    pkg = json.loads((ROOT / "frontend" / "package.json").read_text())
    summary = []
    for name in sorted(pkg.get("dependencies", {})):
        d = ROOT / "frontend" / "node_modules" / name
        if not d.exists():
            summary.append(f"{name} — (node_modules absent lors de la génération)")
            continue
        meta = json.loads((d / "package.json").read_text())
        summary.append(f"{name} {meta.get('version', '')} — {meta.get('license', 'voir fichier')}")
        for f in d.iterdir():
            if f.is_file() and f.name.upper().startswith(("LICENSE", "LICENCE")):
                out = target / "javascript" / f"{name.replace('/', '__')}-{f.name}"
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(f.read_bytes())
    return summary


def build_licenses(target: Path) -> None:
    target.mkdir(parents=True, exist_ok=True)
    (target / "fonts").mkdir(exist_ok=True)
    for f in (ROOT / "resources" / "fonts").glob("OFL-*.txt"):
        (target / "fonts" / f.name).write_bytes(f.read_bytes())
    py = python_licenses(target)
    js = js_licenses(target)
    lines = ["MATUVU — composants tiers", "=" * 40, "",
             "Polices : Inter et Plus Jakarta Sans — SIL Open Font License 1.1 (voir fonts/)", "",
             "Python (backend, inclus dans _internal/) :"] + [f"  - {s}" for s in py] + \
            ["", "JavaScript (interface, compilée dans _internal/frontend_dist) :"] + [f"  - {s}" for s in js] + \
            ["", "Python lui-même : Python Software Foundation License."]
    (target / "THIRD_PARTY_LICENSES.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def version_txt(kind: str) -> str:
    commit = ""
    try:
        commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True,
                                timeout=10).stdout.strip()
    except OSError:
        pass
    return (f"MATUVU {VERSION}\n"
            f"Paquet : {kind}\n"
            f"Date de compilation (UTC) : {datetime.now(timezone.utc):%Y-%m-%d %H:%M}\n"
            f"Commit : {commit or 'n/d'}\n"
            f"Python : {sys.version.split()[0]}\n")


def build_windows(dist_dir: Path) -> Path:
    exe = dist_dir / "MATUVU.exe"
    if not exe.is_file():
        raise SystemExit(f"{exe} introuvable : compilez d'abord avec PyInstaller (BUILD_WINDOWS.bat).")
    with open(exe, "rb") as f:
        if f.read(2) != b"MZ":
            raise SystemExit("MATUVU.exe n'est pas un exécutable Windows valide.")
    bad = [p for p in dist_dir.rglob("*") if p.is_file() and _forbidden(p.relative_to(dist_dir))]
    if bad:
        raise SystemExit("Fichiers interdits dans la distribution : " + ", ".join(str(b) for b in bad[:10]))
    guide = ROOT / "docs" / "GUIDE_UTILISATEUR.pdf"
    if not guide.exists():
        subprocess.run([sys.executable, str(ROOT / "tools" / "build_guide.py")], check=True)
    RELEASE.mkdir(exist_ok=True)
    out = RELEASE / f"MATUVU-Windows-x64-v{VERSION}.zip"
    lic = RELEASE / "_licenses"
    if lic.exists():
        import shutil
        shutil.rmtree(lic)
    build_licenses(lic)
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        top = "MATUVU"
        for p in sorted(dist_dir.rglob("*")):
            if p.is_file():
                z.write(p, f"{top}/{p.relative_to(dist_dir).as_posix()}")
        for name in ("START_MATUVU.bat", "BACKUP_MATUVU.bat"):
            z.write(ROOT / name, f"{top}/{name}")
        z.write(ROOT / "packaging" / "README.txt", f"{top}/README.txt")
        z.write(guide, f"{top}/GUIDE_UTILISATEUR.pdf")
        z.writestr(f"{top}/VERSION.txt", version_txt("Windows x64 (PyInstaller, mode dossier)"))
        for p in sorted(lic.rglob("*")):
            if p.is_file():
                z.write(p, f"{top}/LICENSES/{p.relative_to(lic).as_posix()}")
    (RELEASE / f"{out.name}.sha256").write_text(f"{sha256(out)}  {out.name}\n")
    print(f"OK {out} ({out.stat().st_size / 1e6:.1f} Mo)")
    return out


def build_source() -> Path:
    RELEASE.mkdir(exist_ok=True)
    out = RELEASE / f"MATUVU-Source-Code-v{VERSION}.zip"
    count = 0
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for p in sorted(ROOT.rglob("*")):
            rel = p.relative_to(ROOT)
            if not p.is_file() or any(part in SOURCE_EXCLUDE_DIRS for part in rel.parts[:-1]):
                continue
            if any(fnmatch.fnmatch(rel.name, pat) for pat in SOURCE_EXCLUDE_FILES):
                continue
            if rel.parts[0] == "frontend" and len(rel.parts) > 1 and rel.parts[1] == "dist":
                continue
            z.write(p, f"MATUVU-{VERSION}/{rel.as_posix()}")
            count += 1
        z.writestr(f"MATUVU-{VERSION}/VERSION.txt", version_txt("Code source"))
    (RELEASE / f"{out.name}.sha256").write_text(f"{sha256(out)}  {out.name}\n")
    print(f"OK {out} ({count} fichiers, {out.stat().st_size / 1e6:.1f} Mo)")
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--windows", metavar="DIST_DIR", help="dossier PyInstaller contenant MATUVU.exe")
    ap.add_argument("--source", action="store_true")
    a = ap.parse_args()
    if not a.windows and not a.source:
        ap.error("--windows DIST_DIR et/ou --source")
    if a.windows:
        build_windows(Path(a.windows).resolve())
    if a.source:
        build_source()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
