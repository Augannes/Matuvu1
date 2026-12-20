"""Uploaded files: type checked by content (magic bytes), size-limited, random names."""
from __future__ import annotations

import hashlib
import secrets
from pathlib import Path

from sqlalchemy.orm import Session

from ..config import runtime
from ..models import Upload
from .errors import BusinessError

MAX_SIZE = 10 * 1024 * 1024
SIGNATURES = {
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/webp": (b"RIFF",),
    "application/pdf": (b"%PDF-",),
}
EXTENSIONS = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "application/pdf": ".pdf"}


def sniff(data: bytes) -> str | None:
    for ctype, sigs in SIGNATURES.items():
        if any(data.startswith(s) for s in sigs):
            if ctype == "image/webp" and data[8:12] != b"WEBP":
                continue
            return ctype
    return None


def save_upload(db: Session, *, data: bytes, original_name: str, purpose: str, owner_user_id: int | None,
                images_only: bool = False, is_public: bool = False) -> Upload:
    if not data:
        raise BusinessError("upload.empty")
    if len(data) > MAX_SIZE:
        raise BusinessError("upload.too_large", status=413)
    ctype = sniff(data)
    if ctype is None or (images_only and not ctype.startswith("image/")):
        raise BusinessError("upload.type_not_allowed", status=415)
    stored = secrets.token_hex(16) + EXTENSIONS[ctype]
    path = runtime.require_paths().uploads / stored
    path.write_bytes(data)
    up = Upload(stored_name=stored, original_name=Path(original_name or "file").name[:255], content_type=ctype,
                size=len(data), sha256=hashlib.sha256(data).hexdigest(), purpose=purpose,
                owner_user_id=owner_user_id, is_public=is_public)
    db.add(up)
    db.flush()
    return up


def upload_path(up: Upload) -> Path:
    return runtime.require_paths().uploads / up.stored_name
