"""External services, with three integration modes (local / demo / connected).

* local      — everything is entered manually; no network call is ever made.
* demo       — simulated providers, every result flagged ``is_simulated``.
* connected  — official interfaces, only when the administrator configured them.

No API is invented: the exchange-rate fetcher only calls the URL configured by the
administrator and reads the JSON field they specify. Online payment providers
(MonCash, NatCash, card) are *not* connected in this version: payments made through
them are recorded manually with their transaction reference.
"""
from __future__ import annotations

import json
import random
import urllib.error
import urllib.request
from decimal import Decimal, InvalidOperation

from sqlalchemy.orm import Session

from ..models import ExchangeRate
from . import settings_service
from .errors import BusinessError


def integration_status(db: Session) -> dict:
    cfg = settings_service.get(db, "integrations")
    return {
        "mode": cfg["mode"],
        "exchange_rate": {"automatic": cfg["mode"] == "connected" and bool(cfg.get("exchange_rate_url")),
                          "url_configured": bool(cfg.get("exchange_rate_url"))},
        "payments": {"moncash": "manual", "natcash": "manual", "card": "manual", "transfer": "manual",
                     "online_available": False,
                     "note": "integration.payments_manual"},
        "whatsapp": {"mode": "click_to_chat", "api": False},
    }


def _extract(data, path: str):
    cur = data
    for part in [p for p in path.split(".") if p]:
        if isinstance(cur, list):
            cur = cur[int(part)]
        else:
            cur = cur[part]
    return cur


def refresh_exchange_rate(db: Session, user_id: int | None) -> ExchangeRate:
    cfg = settings_service.get(db, "integrations")
    mode = cfg["mode"]
    if mode == "local":
        raise BusinessError("integration.local_mode")
    if mode == "demo":
        base = settings_service.current_rate_x10000(db)
        rate = base + random.randint(-5_000, 5_000)
        row = ExchangeRate(currency="USD", rate_x10000=rate, source="demo", is_simulated=True, recorded_by=user_id)
        db.add(row)
        db.flush()
        return row
    url = cfg.get("exchange_rate_url")
    if not url or not url.startswith("https://"):
        raise BusinessError("integration.not_configured")
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:  # noqa: S310 - admin-configured HTTPS URL
            data = json.loads(resp.read(1_000_000).decode("utf-8"))
        value = Decimal(str(_extract(data, cfg.get("exchange_rate_json_path") or "")))
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise BusinessError("integration.offline", status=503) from exc
    except (ValueError, KeyError, IndexError, TypeError, InvalidOperation) as exc:
        raise BusinessError("integration.bad_response", status=502) from exc
    rate = int((value * 10_000).to_integral_value())
    if not (10 * 10_000 <= rate <= 1_000 * 10_000):
        raise BusinessError("integration.bad_response", status=502)
    row = ExchangeRate(currency="USD", rate_x10000=rate, source="connected", recorded_by=user_id)
    db.add(row)
    db.flush()
    return row
