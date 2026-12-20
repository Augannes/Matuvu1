"""Security, financial and data journal."""
from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.orm import Session

from ..models import AuditLog

log = logging.getLogger("matuvu.audit")


def record(
    db: Session,
    category: str,
    action: str,
    *,
    user_id: int | None = None,
    entity: str | None = None,
    entity_id: int | None = None,
    details: dict[str, Any] | None = None,
    ip: str | None = None,
) -> None:
    db.add(AuditLog(category=category, action=action, user_id=user_id, entity=entity, entity_id=entity_id,
                    details=details, ip=ip))
    log.info("%s %s user=%s %s#%s", category, action, user_id, entity, entity_id)
