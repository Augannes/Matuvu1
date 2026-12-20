"""Check that every static translation key used by the frontend exists in fr/en/ht and that the
three files have the same key structure. Usage: python tools/check_translations.py"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "frontend" / "src"
TR = ROOT / "resources" / "translations"


def flatten(d, prefix=""):
    out = {}
    for k, v in d.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(flatten(v, key + "."))
        else:
            out[key] = v
    return out


def used_keys():
    keys = set()
    pat = re.compile(r"""\bt\(\s*["'`]([a-z_][a-zA-Z0-9_.]*)["'`]""")
    lit = re.compile(r'"((?:admin|client)\.nav\.[a-z_]+)"')
    for f in list(SRC.rglob("*.tsx")) + list(SRC.rglob("*.ts")):
        s = f.read_text(encoding="utf-8")
        keys.update(pat.findall(s))
        keys.update(lit.findall(s))
    return keys


def main() -> int:
    files = {lang: flatten(json.loads((TR / f"{lang}.json").read_text(encoding="utf-8"))) for lang in ("fr", "en", "ht")}
    ok = True
    base = set(files["fr"])
    for lang, flat in files.items():
        missing = sorted(base - set(flat))
        extra = sorted(set(flat) - base)
        if missing or extra:
            ok = False
            print(f"[{lang}] missing: {missing[:50]} extra: {extra[:50]}")
        placeholders = {k: set(re.findall(r"{{(\w+)}}", json.dumps(v))) for k, v in flat.items()}
        for k, ph in placeholders.items():
            ref = set(re.findall(r"{{(\w+)}}", json.dumps(files["fr"].get(k, ""))))
            if ph != ref:
                ok = False
                print(f"[{lang}] placeholder mismatch for {k}: {ph} vs {ref}")
    for k in sorted(used_keys()):
        if k not in base and not any(b.startswith(k + ".") for b in base):
            ok = False
            print(f"[fr] key used in code but missing: {k}")
    print("OK" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
