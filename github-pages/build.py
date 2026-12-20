"""Build the MATUVU test version for GitHub Pages (static site, backend running in the browser).

    python github-pages/build.py --pyodide PATH/TO/pyodide --base /Matuvu1/

  --pyodide   extracted Pyodide 0.29.0 full distribution (pyodide-0.29.0.tar.bz2 from the Pyodide GitHub releases)
  --base      URL path the site is served from (GitHub Pages project site: /<repository>/)
  --out       output folder (default: github-pages/dist)

The output is self-contained: interface, Python runtime, packages and MATUVU backend are all served from
the same site. Nothing is loaded from a third-party CDN.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PYODIDE_VERSION = "0.29.0"

# Pyodide packages loaded by web/worker.js (their dependencies are resolved from pyodide-lock.json)
PYODIDE_PACKAGES = ["fastapi", "pydantic", "sqlalchemy", "sqlite3", "pillow", "argon2-cffi", "charset-normalizer",
                    "jinja2", "idna"]
# Pure-Python packages not shipped with Pyodide (versions compatible with Pyodide's Pillow 11)
EXTRA_WHEELS = ["reportlab==4.4.10", "openpyxl==3.1.5", "et_xmlfile==2.0.0", "alembic==1.20.1", "Mako==1.4.3",
                "email-validator==2.4.0", "dnspython==2.9.2", "python-multipart==0.0.37", "typing-inspection==0.4.5"]
PYODIDE_CORE = ["pyodide.js", "pyodide.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip",
                "pyodide-lock.json", "package.json"]


def log(msg: str) -> None:
    print(f"[pages] {msg}", flush=True)


def run(cmd: list[str], **kw) -> None:
    log(" ".join(cmd))
    subprocess.run(cmd, check=True, **kw)


def build_frontend(out: Path, base: str) -> None:
    npx = "npx.cmd" if os.name == "nt" else "npx"
    env = {**os.environ, "MATUVU_BASE": base}
    run([npx, "vite", "build", "--outDir", str(out), "--emptyOutDir"], cwd=ROOT / "frontend", env=env)


def patch_index(out: Path, base: str, build: str) -> None:
    index = out / "index.html"
    html = index.read_text(encoding="utf-8")
    m = re.search(r'<script type="module" crossorigin src="([^"]+)"></script>', html)
    if not m:
        raise SystemExit("frontend entry script not found in index.html")
    loader = f'<script type="module" src="{base}web/loader.js?v={build}" data-app="{m.group(1)}"></script>'
    html = html.replace(m.group(0), loader)
    html = html.replace("<title>", '<meta name="robots" content="noindex">\n    <title>', 1)
    index.write_text(html, encoding="utf-8")
    shutil.copyfile(index, out / "404.html")  # GitHub Pages: deep links (/Matuvu1/admin/…) load the app
    (out / ".nojekyll").write_text("")


def copy_pyodide(src: Path, dest: Path) -> int:
    lock = json.loads((src / "pyodide-lock.json").read_text())
    pkgs = lock["packages"]
    todo, seen = list(PYODIDE_PACKAGES), set()
    while todo:
        name = todo.pop().lower().replace("_", "-")
        if name in seen:
            continue
        if name not in pkgs:
            raise SystemExit(f"package {name} missing from pyodide-lock.json")
        seen.add(name)
        todo.extend(pkgs[name].get("depends", []))
    dest.mkdir(parents=True)
    size = 0
    for f in PYODIDE_CORE + sorted(pkgs[n]["file_name"] for n in seen):
        shutil.copyfile(src / f, dest / f)
        size += (dest / f).stat().st_size
    log(f"pyodide: {len(seen)} packages ({', '.join(sorted(seen))})")
    return size


def download_wheels(dest: Path) -> list[str]:
    dest.mkdir(parents=True)
    run([sys.executable, "-m", "pip", "download", "--quiet", "--no-deps", "--only-binary", ":all:", "--platform", "any",
         "--python-version", "3.13", "--implementation", "py", "-d", str(dest), *EXTRA_WHEELS])
    return sorted(p.name for p in dest.glob("*.whl"))


def zip_backend(dest: Path) -> int:
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as z:
        z.write(ROOT / "backend" / "__init__.py", "backend/__init__.py")
        for folder in (ROOT / "backend" / "app", ROOT / "backend" / "migrations"):
            for f in sorted(folder.rglob("*")):
                if f.is_file() and "__pycache__" not in f.parts:
                    z.write(f, f.relative_to(ROOT).as_posix())
        for sub in ("fonts", "translations"):
            for f in sorted((ROOT / "resources" / sub).glob("*")):
                z.write(f, f.relative_to(ROOT).as_posix())
    return dest.stat().st_size


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pyodide", required=True, type=Path)
    ap.add_argument("--base", default="/Matuvu1/")
    ap.add_argument("--out", type=Path, default=HERE / "dist")
    a = ap.parse_args()
    base = "/" + a.base.strip("/") + "/" if a.base.strip("/") else "/"
    if not (a.pyodide / "pyodide.asm.wasm").exists():
        raise SystemExit(f"{a.pyodide} is not an extracted Pyodide {PYODIDE_VERSION} distribution")
    out = a.out.resolve()
    build = time.strftime("%Y%m%d%H%M%S")

    build_frontend(out, base)
    patch_index(out, base, build)
    web = out / "web"
    web.mkdir()
    for name in ("loader.js", "worker.js", "bridge.py"):
        text = (HERE / "src" / name).read_text(encoding="utf-8").replace("__BUILD__", build)
        (web / name).write_text(text, encoding="utf-8")
    (out / "sw.js").write_text((HERE / "src" / "sw.js").read_text(encoding="utf-8"), encoding="utf-8")
    py_size = copy_pyodide(a.pyodide, web / "pyodide")
    wheels = download_wheels(web / "wheels")
    app_size = zip_backend(web / "matuvu-app.zip")
    (web / "manifest.json").write_text(json.dumps({"build": build, "app": "matuvu-app.zip", "wheels": wheels}, indent=2))

    bad = [p for p in out.rglob("*") if p.suffix in (".db", ".log", ".env") or p.name == "settings.json"]
    if bad:
        raise SystemExit(f"forbidden files in the site: {bad}")
    total = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
    log(f"OK {out} — base {base}, build {build}, total {total / 1e6:.1f} Mo "
        f"(python {py_size / 1e6:.1f} Mo, backend {app_size / 1e6:.2f} Mo, {len(wheels)} wheels)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
