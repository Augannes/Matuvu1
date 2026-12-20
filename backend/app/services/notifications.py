"""Client notifications (outbox).

No WhatsApp Business API is called: MATUVU prepares the message and a
``https://wa.me/<number>?text=...`` click-to-chat link (official WhatsApp feature)
or a ``mailto:`` link that the agent opens manually. In *demo* integration mode the
message is marked as ``simulated``.
"""
from __future__ import annotations

import re
from urllib.parse import quote

from sqlalchemy.orm import Session

from ..models import Client, Notification
from . import settings_service

TEMPLATES = {
    "quote_sent": {
        "fr": "Bonjour {name}, votre devis {number} est prêt : total {total}. Il est valable jusqu'au {valid}. — MATUVU",
        "ht": "Bonjou {name}, devi {number} ou a pare : total {total}. Li valab jiska {valid}. — MATUVU",
        "en": "Hello {name}, your quote {number} is ready: total {total}. Valid until {valid}. — MATUVU",
    },
    "payment_received": {
        "fr": "Bonjour {name}, nous avons reçu votre paiement {number} de {amount} pour la commande {order}. Merci ! — MATUVU",
        "ht": "Bonjou {name}, nou resevwa peman {number} ou a ki fè {amount} pou kòmand {order}. Mèsi ! — MATUVU",
        "en": "Hello {name}, we received your payment {number} of {amount} for order {order}. Thank you! — MATUVU",
    },
    "order_status": {
        "fr": "Bonjour {name}, votre commande {number} est maintenant : {status}. — MATUVU",
        "ht": "Bonjou {name}, kòmand {number} ou a kounye a : {status}. — MATUVU",
        "en": "Hello {name}, your order {number} is now: {status}. — MATUVU",
    },
    "parcel_ready": {
        "fr": "Bonjour {name}, votre colis {code} est disponible chez MATUVU. Retrait gratuit jusqu'au {until}. — MATUVU",
        "ht": "Bonjou {name}, koli {code} ou a disponib lakay MATUVU. Ou ka vin pran l gratis jiska {until}. — MATUVU",
        "en": "Hello {name}, your parcel {code} is ready at MATUVU. Free pickup until {until}. — MATUVU",
    },
    "claim_update": {
        "fr": "Bonjour {name}, votre réclamation {number} a été mise à jour : {status}. — MATUVU",
        "ht": "Bonjou {name}, reklamasyon {number} ou a chanje : {status}. — MATUVU",
        "en": "Hello {name}, your claim {number} has been updated: {status}. — MATUVU",
    },
}


def format_htg(cents: int) -> str:
    sign = "-" if cents < 0 else ""
    cents = abs(cents)
    units, frac = divmod(cents, 100)
    grouped = f"{units:,}".replace(",", " ")
    return f"{sign}{grouped},{frac:02d} HTG"


def _digits(phone: str | None) -> str:
    return re.sub(r"\D", "", phone or "")


def queue(db: Session, client: Client, template: str, entity: str | None = None, entity_id: int | None = None,
          **params) -> Notification:
    lang = client.preferred_language if client.preferred_language in ("fr", "ht", "en") else "fr"
    body = TEMPLATES[template][lang].format(name=client.full_name, **params)
    subject = body.split(":")[0][:200]
    mode = settings_service.get(db, "integrations").get("mode", "local")
    number = _digits(client.whatsapp or client.phone)
    if number:
        channel, link = "whatsapp", f"https://wa.me/{number}?text={quote(body)}"
    elif client.email:
        channel, link = "email", f"mailto:{client.email}?subject={quote('MATUVU')}&body={quote(body)}"
    else:
        channel, link = "manual", None
    n = Notification(client_id=client.id, channel=channel, subject=subject, body=body, link=link,
                     status="simulated" if mode == "demo" else "pending", entity=entity, entity_id=entity_id,
                     is_demo=client.is_demo)
    db.add(n)
    return n
