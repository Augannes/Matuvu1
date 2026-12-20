"""Role-based permissions.

Permissions are plain strings ``<module>.<action>``. The ``admin`` role always
has every permission; the other system roles are seeded with sensible defaults
that administrators may edit in the back-office.
"""
from __future__ import annotations

MODULES = [
    "dashboard", "clients", "requests", "quotes", "orders", "payments", "suppliers", "forwarders",
    "parcels", "stock", "sales", "reservations", "deliveries", "claims", "revenues", "expenses",
    "funds", "users", "reports", "settings", "backups", "audit", "messages",
]

ALL_PERMISSIONS: list[str] = sorted(
    {f"{m}.read" for m in MODULES}
    | {f"{m}.write" for m in MODULES if m not in ("dashboard", "reports", "audit")}
    | {"reports.export", "roles.write", "backups.restore"}
)

_R = lambda *mods: [f"{m}.read" for m in mods]  # noqa: E731
_W = lambda *mods: [f"{m}.write" for m in mods]  # noqa: E731

DEFAULT_ROLES: dict[str, dict] = {
    "admin": {"name": "Administrateur", "permissions": ALL_PERMISSIONS, "is_staff": True},
    "manager": {
        "name": "Gérant(e)",
        "permissions": sorted(set(ALL_PERMISSIONS) - {"roles.write", "users.write", "backups.restore", "settings.write"}),
        "is_staff": True,
    },
    "agent": {
        "name": "Agent commercial et suivi des commandes",
        "permissions": sorted(
            _R("dashboard", "clients", "requests", "quotes", "orders", "payments", "suppliers", "forwarders",
               "parcels", "reservations", "claims", "messages", "stock")
            + _W("clients", "requests", "quotes", "orders", "payments", "reservations", "claims", "messages")
        ),
        "is_staff": True,
    },
    "logistics": {
        "name": "Agent de réception, vente et distribution",
        "permissions": sorted(
            _R("dashboard", "clients", "orders", "parcels", "stock", "sales", "reservations", "deliveries",
               "forwarders", "claims")
            + _W("parcels", "stock", "sales", "reservations", "deliveries")
        ),
        "is_staff": True,
    },
    "accountant": {
        "name": "Analyste financier",
        "permissions": sorted(
            _R("dashboard", "clients", "orders", "payments", "revenues", "expenses", "funds", "reports", "sales",
               "suppliers")
            + _W("payments", "revenues", "expenses", "funds")
            + ["reports.export"]
        ),
        "is_staff": True,
    },
    "client": {"name": "Client", "permissions": [], "is_staff": False},
}
