"""FR / HT / EN translation files have identical keys and placeholders, and cover every key used by the UI."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_translation_files_complete():
    r = subprocess.run([sys.executable, str(ROOT / "tools" / "check_translations.py")], capture_output=True, text=True,
                       cwd=str(ROOT))
    assert r.returncode == 0 and "OK" in r.stdout, r.stdout + r.stderr
