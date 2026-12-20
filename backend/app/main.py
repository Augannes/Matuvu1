"""FastAPI application factory. Serves the JSON API under /api and the compiled React app."""
from __future__ import annotations

import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import frontend_dist_dir, runtime
from .database.migrate import upgrade
from .database.session import db_session
from .services import backups
from .services.bootstrap import ensure_roles
from .services.errors import BusinessError
from .version import VERSION

log = logging.getLogger("matuvu")

CSP = ("default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; "
       "font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")


def setup_logging() -> None:
    paths = runtime.require_paths()
    root = logging.getLogger()
    if any(isinstance(h, RotatingFileHandler) for h in root.handlers):
        return
    handler = RotatingFileHandler(paths.logs / "matuvu.log", maxBytes=2_000_000, backupCount=5, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root.addHandler(handler)
    root.setLevel(logging.INFO)


def initialize() -> dict:
    """Create/upgrade the database and seed system roles. Safe to call repeatedly."""
    result = upgrade()
    with db_session() as db:
        ensure_roles(db)
    return result


def create_app(init: bool = True) -> FastAPI:
    setup_logging()
    if init:
        initialize()
    app = FastAPI(title="MATUVU API", version=VERSION, docs_url=None, redoc_url=None,
                  openapi_url="/api/openapi.json")

    @app.middleware("http")
    async def guard(request: Request, call_next):
        if backups.maintenance.is_set() and request.url.path.startswith("/api"):
            return JSONResponse({"detail": "maintenance"}, status_code=503)
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = request.headers.get("origin")
            host = request.headers.get("host", "")
            if origin and origin != "null" and urlparse(origin).netloc != host:
                return JSONResponse({"detail": "origin.forbidden"}, status_code=403)
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        response.headers.setdefault("Content-Security-Policy", CSP)
        if request.url.path.startswith("/api"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    @app.exception_handler(BusinessError)
    async def business_error(_: Request, exc: BusinessError):
        return JSONResponse({"detail": exc.code, "params": exc.params}, status_code=exc.status)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError):
        fields = [{"field": ".".join(str(x) for x in e["loc"][1:]), "type": e["type"], "msg": e["msg"]}
                  for e in exc.errors()]
        return JSONResponse({"detail": "validation.error", "fields": fields}, status_code=422)

    from .api import admin_logistics, admin_sales, admin_system, auth, client_space, public

    app.include_router(public.router, prefix="/api", tags=["public"])
    app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
    app.include_router(client_space.router, prefix="/api/client", tags=["client"])
    app.include_router(admin_system.router, prefix="/api/admin", tags=["admin"])
    app.include_router(admin_sales.router, prefix="/api/admin", tags=["admin-sales"])
    app.include_router(admin_logistics.router, prefix="/api/admin", tags=["admin-logistics"])

    dist = frontend_dist_dir()
    if (dist / "assets").exists():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "not_found"}, status_code=404)
        candidate = (dist / full_path).resolve()
        if full_path and candidate.is_file() and Path(dist.resolve()) in candidate.parents:
            return FileResponse(candidate)
        index = dist / "index.html"
        if index.exists():
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return JSONResponse({"detail": "frontend_not_built"}, status_code=503)

    return app
