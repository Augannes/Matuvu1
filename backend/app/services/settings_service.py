"""Business settings (company, pricing, integrations) persisted in the ``settings`` table.

Default values come from the MATUVU business plan (PAPEJ, Nov. 2026):
  * particuliers: 10 % du prix ;
  * entrepreneurs / commerçants: 7 % + 1 000 HTG ;
  * institutions: 6 % + 1 500 HTG ;
  * transport international: 650 HTG par livre facturée ;
  * retrait gratuit pendant 7 jours, livraison à domicile 500 HTG ;
  * devis sous 24 h ouvrables, validité 48 h ; taux ≈ 130,5 HTG/USD ;
  * réclamations enregistrées sous 24 h, réponse sous 72 h.
"""
from __future__ import annotations

import copy
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import ExchangeRate, Setting

DEFAULTS: dict[str, dict[str, Any]] = {
    "company": {
        "name": "MATUVU",
        "legal_name": "MATUVU — Entreprise individuelle",
        "tagline": "Achat international, logistique et distribution",
        "address": "Delmas",
        "city": "Delmas, Ouest, Haïti",
        "phone": "",
        "whatsapp": "",
        "email": "",
        "website": "",
        "nif": "",
        "patente": "",
        "currency": "HTG",
        "default_language": "fr",
        "logo_upload_id": None,
        "opening_hours": "Lundi – Samedi, 9 h – 17 h",
        "legal_notes": "",
    },
    "pricing": {
        "individual": {"bp": 1000, "fixed_cents": 0},
        "entrepreneur": {"bp": 700, "fixed_cents": 100_000},
        "institution": {"bp": 600, "fixed_cents": 150_000},
        "transport_per_lb_cents": 65_000,
        "handling_cents": 0,
        "home_delivery_cents": 50_000,
        "free_storage_days": 7,
        "storage_fee_per_day_cents": 0,
        "quote_validity_hours": 48,
        "quote_response_hours": 24,
        "claim_registration_hours": 24,
        "claim_response_hours": 72,
        "reservation_hours": 48,
    },
    "integrations": {
        "mode": "local",  # local | demo | connected
        "exchange_rate_url": "",
        "exchange_rate_json_path": "",
        "whatsapp_enabled": True,
    },
    "setup": {"completed": False, "completed_at": None},
    "backup": {"auto": True, "retention": 14, "last_auto": None},
}

DEFAULT_RATE_X10000 = 1_305_000  # 130.5 HTG / USD


def _merge(base: dict, override: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in (override or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _merge(out[k], v)
        else:
            out[k] = v
    return out


def get(db: Session, key: str) -> dict[str, Any]:
    row = db.get(Setting, key)
    return _merge(DEFAULTS.get(key, {}), row.value if row and isinstance(row.value, dict) else {})


def put(db: Session, key: str, values: dict[str, Any]) -> dict[str, Any]:
    merged = _merge(get(db, key), values)
    row = db.get(Setting, key)
    if row is None:
        db.add(Setting(key=key, value=merged))
    else:
        row.value = merged
    db.flush()
    return merged


def is_setup_complete(db: Session) -> bool:
    return bool(get(db, "setup").get("completed"))


def current_rate_x10000(db: Session, currency: str = "USD") -> int:
    if currency == "HTG":
        return 10_000
    stmt = select(ExchangeRate).where(ExchangeRate.currency == currency)
    if get(db, "integrations").get("mode") != "demo":
        stmt = stmt.where(ExchangeRate.is_simulated.is_(False))  # simulated rates never used for real quotes
    row = db.execute(stmt.order_by(ExchangeRate.created_at.desc(), ExchangeRate.id.desc()).limit(1)).scalar_one_or_none()
    return row.rate_x10000 if row else DEFAULT_RATE_X10000
