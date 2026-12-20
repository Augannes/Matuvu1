"""Launcher (MATUVU.exe entry point): options, check, backup, port conflict, single instance, clean stop."""
import os
import signal
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
LAUNCHER = str(ROOT / "launcher.py")


def run(args, home, timeout=60):
    env = {**os.environ, "MATUVU_HOME": str(home), "PYTHONIOENCODING": "utf-8"}
    return subprocess.run([sys.executable, LAUNCHER, *args], capture_output=True, text=True, env=env, timeout=timeout,
                          cwd=str(ROOT))


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_version_and_help(tmp_path):
    r = run(["--version"], tmp_path)
    assert r.returncode == 0 and "MATUVU 1.0.0" in r.stdout
    r = run(["--help"], tmp_path)
    assert r.returncode == 0 and "--portable" in r.stdout and "--backup" in r.stdout


def test_check_creates_database_in_data_folder(tmp_path):
    r = run(["--check"], tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "Application status : Ready" in r.stdout
    assert (tmp_path / "data" / "matuvu.db").exists()
    for d in ("backups", "uploads", "documents", "exports", "logs", "config"):
        assert (tmp_path / d).is_dir()


def test_backup_option_creates_archive(tmp_path):
    assert run(["--check"], tmp_path).returncode == 0
    r = run(["--backup"], tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert list((tmp_path / "backups").glob("matuvu-backup-*.zip"))


def test_choose_port_skips_busy_port():
    sys.path.insert(0, str(ROOT))
    import launcher

    with socket.socket() as busy:
        busy.bind(("127.0.0.1", 0))
        busy.listen()
        port = busy.getsockname()[1]
        assert launcher.port_free("127.0.0.1", port) is False
        chosen = launcher.choose_port("127.0.0.1", port)
        assert chosen is not None and chosen != port


@pytest.mark.skipif(sys.platform.startswith("win"), reason="POSIX signal handling used to simulate Ctrl+C")
def test_server_runs_locally_single_instance_and_stops_cleanly(tmp_path):
    port = free_port()
    env = {**os.environ, "MATUVU_HOME": str(tmp_path), "PYTHONIOENCODING": "utf-8"}
    p = subprocess.Popen([sys.executable, LAUNCHER, "--no-browser", "--port", str(port)], stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True, env=env, cwd=str(ROOT))
    try:
        url = f"http://127.0.0.1:{port}/api/health"
        for _ in range(100):
            try:
                with urllib.request.urlopen(url, timeout=1) as resp:
                    if resp.status == 200:
                        break
            except OSError:
                time.sleep(0.2)
        else:
            pytest.fail("server did not start")
        # second instance must not start a second server on the same data
        r = run(["--no-browser", "--port", str(port + 1)], tmp_path, timeout=30)
        assert r.returncode == 0
        assert "déjà" in r.stdout.lower() or "already" in r.stdout.lower()
        with pytest.raises(OSError):
            urllib.request.urlopen(f"http://127.0.0.1:{port + 1}/api/health", timeout=1)
        # Ctrl+C
        p.send_signal(signal.SIGINT)
        out, _ = p.communicate(timeout=20)
        assert p.returncode == 0, out
        assert "MATUVU APPLICATION" in out and "http://127.0.0.1:" in out
    finally:
        if p.poll() is None:
            p.kill()
