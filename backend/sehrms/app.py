import os
import sqlite3
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import auth, dashboard, geocoding, incidents, resources
from .db import DB, db_path, initialize


def create_app(database=None):
    path = database or db_path()

    @asynccontextmanager
    async def lifespan(app):
        initialize(path)
        yield

    app = FastAPI(
        title="SEHRMS emergency resource API", version="1.0", lifespan=lifespan
    )
    origins = [
        s.strip() for s in os.getenv("SEHRMS_CORS_ORIGINS", "").split(",") if s.strip()
    ]
    if origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["Content-Type", "Authorization", "X-Report-Token"],
        )
    app.state.database = path
    app.state.limiter = auth.RateLimiter()
    for router in (
        auth.router,
        resources.router,
        incidents.router,
        dashboard.router,
        geocoding.router,
    ):
        app.include_router(router)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, error: RequestValidationError):
        # Raw request values can contain passwords or non-serializable numbers.
        issues = [
            {k: issue[k] for k in ("loc", "msg", "type")} for issue in error.errors()
        ]
        return JSONResponse({"detail": issues}, status_code=422)

    @app.exception_handler(sqlite3.IntegrityError)
    async def conflict(request: Request, error: sqlite3.IntegrityError):
        return JSONResponse(
            {"detail": "Record conflicts with an existing resource"}, status_code=409
        )

    @app.get("/health", tags=["Service"])
    def health(db: DB):
        db.execute("SELECT id FROM facilities LIMIT 1").fetchone()
        return {"status": "ok"}

    return app
