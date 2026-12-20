"""Atomic, gap-tolerant document numbering: PREFIX-YYYY-NNNNN."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import text
from sqlalchemy.orm import Session

PREFIXES = {
    "client": "CLI",
    "request": "DEM",
    "quote": "DEV",
    "order": "CMD",
    "payment": "PAY",
    "parcel": "COL",
    "delivery": "LIV",
    "claim": "REC",
    "sale": "VTE",
    "reservation": "RES",
    "revenue": "RCT",
    "expense": "DEP",
    "fund": "FND",
}


def next_number(db: Session, kind: str, with_year: bool = True) -> str:
    prefix = PREFIXES[kind]
    year = datetime.now().year
    key = f"{kind}:{year}" if with_year else kind
    db.execute(text("INSERT OR IGNORE INTO counters(key, value) VALUES (:k, 0)"), {"k": key})
    value = db.execute(text("UPDATE counters SET value = value + 1 WHERE key = :k RETURNING value"), {"k": key}).scalar_one()
    if with_year:
        return f"{prefix}-{year}-{value:05d}"
    return f"{prefix}-{value:05d}"
