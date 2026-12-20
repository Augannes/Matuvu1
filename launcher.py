"""MATUVU launcher — entry point of MATUVU.exe.

Checks the environment, prepares the data folder, creates/migrates the SQLite
database, starts the local web server on 127.0.0.1 and opens the browser.
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

from backend.app.config import (DEFAULT_HOST, DEFAULT_PORT, bundle_dir, default_data_root, frontend_dist_dir,
                                migrations_dir, portable_data_root, resources_dir, runtime)
from backend.app.version import APP_NAME, VERSION

LINE = "=" * 50


def _console_utf8() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[attr-defined]
        except (AttributeError, ValueError):
            pass


def banner(lines: list[tuple[str, str]] | None = None) -> None:
    print(LINE)
    print(f"{APP_NAME + ' APPLICATION':^50}")
    print(LINE)
    print()
    for k, v in lines or []:
        print(f"{k} : {v}")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        prog="MATUVU.exe",
        description="MATUVU — application locale d'achat international, logistique et distribution.",
        epilog="Exemples :  MATUVU.exe   |   MATUVU.exe --port 8081 --no-browser   |   MATUVU.exe --backup",
    )
    p.add_argument("--port", type=int, default=None, help=f"port du serveur local (défaut : {DEFAULT_PORT})")
    p.add_argument("--host", default=None, help=f"interface d'écoute (défaut : {DEFAULT_HOST}, locale uniquement)")
    p.add_argument("--no-browser", action="store_true", help="ne pas ouvrir automatiquement le navigateur")
    p.add_argument("--portable", action="store_true",
                   help="mode portable : données dans le dossier MATUVU_DATA à côté de l'exécutable")
    p.add_argument("--data-dir", default=None, help="dossier de données personnalisé")
    p.add_argument("--demo", action="store_true",
                   help="mode démonstration : base séparée avec données fictives et prestataires simulés")
    p.add_argument("--backup", action="store_true", help="créer une sauvegarde complète puis quitter")
    p.add_argument("--check", action="store_true", help="vérifier l'installation et la configuration puis quitter")
    p.add_argument("--version", action="store_true", help="afficher la version puis quitter")
    return p.parse_args(argv)


# --------------------------------------------------------------------------- data folder
def _writable(path: Path) -> bool:
    try:
        path.mkdir(parents=True, exist_ok=True)
        probe = path / f".write-test-{os.getpid()}"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink()
        return True
    except OSError:
        return False


def resolve_root(args: argparse.Namespace) -> tuple[Path, str]:
    if args.data_dir:
        root, mode = Path(args.data_dir).expanduser().resolve(), "custom"
    elif args.portable or os.environ.get("MATUVU_PORTABLE") == "1":
        root, mode = portable_data_root(), "portable"
        if not _writable(root):
            print(f"[!] Dossier portable non accessible en écriture : {root}")
            print("    Utilisation du dossier utilisateur par défaut.")
            root, mode = default_data_root(), "standard"
    else:
        root, mode = default_data_root(), "standard"
    if args.demo:
        root = root / "demo"
    return root, mode


# --------------------------------------------------------------------------- single instance
class InstanceLock:
    """OS-level exclusive lock on <data>/matuvu.lock (released automatically if the process dies)."""

    def __init__(self, data_dir: Path):
        self.path = data_dir / "matuvu.lock"
        self.info = data_dir / "instance.json"
        self._fh = None

    def acquire(self) -> bool:
        self._fh = open(self.path, "a+b")
        try:
            if sys.platform.startswith("win"):
                import msvcrt

                self._fh.seek(0)
                msvcrt.locking(self._fh.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(self._fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            self._fh.close()
            self._fh = None
            return False

    def write_url(self, url: str) -> None:
        self.info.write_text(json.dumps({"url": url, "pid": os.getpid()}), encoding="utf-8")

    def running_url(self) -> str | None:
        try:
            return json.loads(self.info.read_text(encoding="utf-8")).get("url")
        except (OSError, ValueError):
            return None

    def release(self) -> None:
        if self._fh is None:
            return
        try:
            if sys.platform.startswith("win"):
                import msvcrt

                self._fh.seek(0)
                msvcrt.locking(self._fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl

                fcntl.flock(self._fh.fileno(), fcntl.LOCK_UN)
        except OSError:
            pass
        self._fh.close()
        self._fh = None
        try:
            self.info.unlink()
        except OSError:
            pass


# --------------------------------------------------------------------------- network
def port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if not sys.platform.startswith("win"):
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False


def choose_port(host: str, wanted: int, attempts: int = 20) -> int | None:
    for port in range(wanted, wanted + attempts):
        if 1 <= port <= 65535 and port_free(host, port):
            return port
    return None


def wait_ready(url: str, timeout: float = 30) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url + "/api/health", timeout=2) as r:
                if r.status == 200:
                    return True
        except OSError:
            time.sleep(0.25)
    return False


# --------------------------------------------------------------------------- commands
def check_files() -> list[tuple[str, bool]]:
    return [
        ("Interface (frontend)", (frontend_dist_dir() / "index.html").exists()),
        ("Migrations", (migrations_dir() / "versions").exists()),
        ("Polices", (resources_dir() / "fonts" / "Inter_400Regular.ttf").exists()),
        ("Traductions", (resources_dir() / "translations" / "fr.json").exists()),
    ]


def cmd_check(args: argparse.Namespace) -> int:
    root, mode = resolve_root(args)
    paths = runtime.configure(root, demo=args.demo, portable=mode == "portable")
    banner([("Version", VERSION), ("Python", sys.version.split()[0]), ("Bundle", str(bundle_dir())),
            ("Data folder", f"{paths.root} ({mode})")])
    ok = True
    print()
    for label, good in check_files():
        print(f"[{'OK' if good else 'ERREUR'}] {label}")
        ok &= good
    writable = _writable(paths.data)
    print(f"[{'OK' if writable else 'ERREUR'}] Dossier de données accessible en écriture")
    ok &= writable
    try:
        from backend.app.database.migrate import status
        from backend.app.database.session import integrity_check
        from backend.app.main import initialize, setup_logging

        setup_logging()
        info = initialize()
        integrity = integrity_check()
        st = status()
        print(f"[{'OK' if integrity == 'ok' else 'ERREUR'}] Intégrité SQLite : {integrity}")
        print(f"[{'OK' if st['up_to_date'] else 'ERREUR'}] Schéma : {st['current']} (cible {st['head']})"
              + (" — migration effectuée" if info.get("migrated") else ""))
        ok &= integrity == "ok" and st["up_to_date"]
        from backend.app.services.documents import render_drawing_check

        pdf_ok = render_drawing_check()
        print(f"[{'OK' if pdf_ok else 'ERREUR'}] Moteur PDF")
        ok &= pdf_ok
    except Exception as exc:  # pragma: no cover - diagnostic output
        print(f"[ERREUR] Base de données : {exc}")
        ok = False
    host = args.host or runtime.settings.host
    port = args.port or runtime.settings.port
    free = port_free(host, port)
    print(f"[{'OK' if free else 'INFO'}] Port {port} {'disponible' if free else 'déjà utilisé (un autre port sera choisi)'}")
    print()
    print("Application status : " + ("Ready" if ok else "Problème détecté"))
    print(LINE)
    return 0 if ok else 1


def cmd_backup(args: argparse.Namespace) -> int:
    root, mode = resolve_root(args)
    runtime.configure(root, demo=args.demo, portable=mode == "portable")
    from backend.app.main import initialize, setup_logging
    from backend.app.services.backups import create_backup

    setup_logging()
    initialize()
    info = create_backup("manual")
    banner([("Version", VERSION), ("Backup", info["name"]), ("Folder", str(runtime.require_paths().backups)),
            ("Size", f"{info['size'] / 1024:.1f} Ko")])
    print(LINE)
    return 0


def _demo_password(paths) -> str:
    cred = paths.config / "demo-credentials.txt"
    if cred.exists():
        for line in cred.read_text(encoding="utf-8").splitlines():
            if line.startswith("password="):
                return line.split("=", 1)[1]
    pwd = "Demo-" + secrets.token_hex(4)
    cred.write_text(f"admin=admin@demo.matuvu\nclient=client@demo.matuvu\npassword={pwd}\n", encoding="utf-8")
    return pwd


def cmd_run(args: argparse.Namespace) -> int:
    root, mode = resolve_root(args)
    paths = runtime.configure(root, demo=args.demo, portable=mode == "portable")
    host = args.host or runtime.settings.host
    wanted = args.port or runtime.settings.port

    missing = [label for label, good in check_files() if not good]
    if missing:
        banner([("Version", VERSION), ("Application status", "ERREUR — fichiers manquants : " + ", ".join(missing))])
        return 2

    lock = InstanceLock(paths.data)
    if not lock.acquire():
        url = lock.running_url() or f"http://{host}:{wanted}"
        banner([("Version", VERSION), ("Application status", "Already running")])
        print(f"\nMATUVU est déjà en cours d'exécution :\n{url}\n")
        if not args.no_browser:
            webbrowser.open(url)
        print(LINE)
        return 0

    try:
        from backend.app.database.session import dispose_engine, integrity_check
        from backend.app.main import create_app, initialize, setup_logging
        from backend.app.services.backups import AutoBackup

        setup_logging()
        mig = initialize()
        db_status = "OK" if integrity_check() == "ok" else "ERREUR"
        demo_pwd = None
        if args.demo:
            from backend.app.database.session import db_session
            from backend.app.services.demo import ensure_demo_environment

            demo_pwd = _demo_password(paths)
            with db_session() as db:
                ensure_demo_environment(db, demo_pwd)

        port = choose_port(host, wanted)
        if port is None:
            banner([("Version", VERSION), ("Application status", f"ERREUR — aucun port libre à partir de {wanted}")])
            return 3
        url = f"http://{host}:{port}"
        lines = [("Version", VERSION), ("Environment", "Démonstration" if args.demo else "Local"),
                 ("Database", "SQLite"), ("Database status", db_status), ("Data folder", str(paths.root))]
        if mig.get("migrated"):
            lines.append(("Migration", f"{mig.get('current')}" + (f" (sauvegarde {mig['backup']})" if mig.get("backup") else "")))
        lines.append(("Application status", "Ready"))
        banner(lines)
        if port != wanted:
            print(f"\n[i] Le port {wanted} est déjà utilisé : port {port} sélectionné automatiquement.")
        if host not in ("127.0.0.1", "localhost"):
            print(f"\n[!] ATTENTION : écoute sur {host} — l'application est accessible depuis le réseau.")
        if demo_pwd:
            print(f"\nComptes de démonstration : admin@demo.matuvu / client@demo.matuvu — mot de passe : {demo_pwd}")
        print(f"\nServer running at:\n{url}\n")

        import uvicorn

        app = create_app(init=False)
        config = uvicorn.Config(app, host=host, port=port, log_level="warning", access_log=False, log_config=None)
        server = uvicorn.Server(config)
        lock.write_url(url)
        auto = AutoBackup()
        auto.start()

        def _open() -> None:
            if wait_ready(f"http://127.0.0.1:{port}" if host in ("0.0.0.0", "::") else url):
                if not args.no_browser and runtime.settings.open_browser:
                    print("Opening MATUVU in your default browser...\n")
                    webbrowser.open(url)
                print("Press CTRL+C to stop the application.")
                print(LINE)
            else:
                print("[!] Le serveur ne répond pas. Consultez le journal :", paths.logs / "matuvu.log")

        threading.Thread(target=_open, daemon=True).start()
        try:
            server.run()
        except KeyboardInterrupt:
            pass
        auto.stop_event.set()
        dispose_engine()
        print("\nMATUVU arrêté proprement. Les données sont enregistrées dans :", paths.root)
        return 0
    finally:
        lock.release()


def main(argv: list[str] | None = None) -> int:
    _console_utf8()
    args = parse_args(argv)
    if args.version:
        print(f"{APP_NAME} {VERSION}")
        return 0
    if args.check:
        return cmd_check(args)
    if args.backup:
        return cmd_backup(args)
    return cmd_run(args)


if __name__ == "__main__":
    import multiprocessing

    multiprocessing.freeze_support()
    sys.exit(main())
