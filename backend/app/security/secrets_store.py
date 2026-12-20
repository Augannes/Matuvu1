"""Storage of sensitive configuration (integration credentials, signing key).

* Windows: data is encrypted with DPAPI (CryptProtectData, current-user scope),
  so the file is unreadable by other Windows accounts or on another machine.
* Other OS: file is written with 0600 permissions.
Secrets are never embedded in the source code or the executable.
"""
from __future__ import annotations

import base64
import json
import os
import sys
from pathlib import Path

from ..config import runtime


def _dpapi(data: bytes, protect: bool) -> bytes:  # pragma: no cover - Windows only
    import ctypes
    from ctypes import wintypes

    class BLOB(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    buf = ctypes.create_string_buffer(data, len(data))
    blob_in = BLOB(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
    blob_out = BLOB()
    fn = crypt32.CryptProtectData if protect else crypt32.CryptUnprotectData
    ok = fn(ctypes.byref(blob_in), None, None, None, None, 0x01, ctypes.byref(blob_out))  # UI_FORBIDDEN
    if not ok:
        raise OSError("DPAPI operation failed")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        kernel32.LocalFree(blob_out.pbData)


def _path() -> Path:
    return runtime.require_paths().config / "secrets.bin"


def _read() -> dict:
    p = _path()
    if not p.exists():
        return {}
    raw = p.read_bytes()
    try:
        if sys.platform.startswith("win"):
            raw = _dpapi(raw, protect=False)
        else:
            raw = base64.b64decode(raw)
        return json.loads(raw.decode("utf-8"))
    except Exception:  # corrupted or from another user/machine
        return {}


def _write(values: dict) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(values).encode("utf-8")
    raw = _dpapi(raw, protect=True) if sys.platform.startswith("win") else base64.b64encode(raw)
    tmp = p.with_suffix(".tmp")
    tmp.write_bytes(raw)
    if not sys.platform.startswith("win"):
        os.chmod(tmp, 0o600)
    tmp.replace(p)


def get_secret(name: str) -> str | None:
    return _read().get(name)


def set_secret(name: str, value: str | None) -> None:
    values = _read()
    if value:
        values[name] = value
    else:
        values.pop(name, None)
    _write(values)


def has_secret(name: str) -> bool:
    return bool(get_secret(name))

