import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

DEFAULT_DB = Path(__file__).resolve().parents[1] / "data" / "sehrms.sqlite3"


def db_path():
    return Path(os.environ.get("SEHRMS_DB", DEFAULT_DB))


def now():
    return datetime.now(UTC).isoformat(timespec="milliseconds")


def connect(path):
    db = sqlite3.connect(
        path, isolation_level=None, timeout=10, check_same_thread=False
    )
    db.row_factory = lambda cursor, row: dict(
        zip((c[0] for c in cursor.description), row)
    )
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialize(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with transaction(path) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(Path(__file__).with_name("schema.sql").read_text())


@contextmanager
def transaction(path, write=False):
    db = connect(path)
    try:
        if write:
            db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()


def connection(request: Request):
    with transaction(
        request.app.state.database, request.method not in {"GET", "HEAD"}
    ) as db:
        if request.method == "GET":
            db.execute("BEGIN")
        yield db


DB = Annotated[sqlite3.Connection, Depends(connection, scope="function")]


def record(db, query, args=()):
    result = db.execute(query, args).fetchone()
    if result is None:
        raise HTTPException(404, "Record not found")
    return result


def digest(secret):
    return hashlib.sha256(secret.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    key = hashlib.scrypt(
        password.encode(),
        salt=bytes.fromhex(salt),
        n=2**15,
        r=8,
        p=1,
        maxmem=64 * 1024**2,
    )
    return salt + ":" + key.hex()


def session_user(db, token):
    row = db.execute(
        """SELECT u.id,email,role,facility_id,ambulance_id,
        EXISTS(SELECT 1 FROM organization_admins WHERE user_id=u.id) AS manage_staff FROM sessions s JOIN users u
        ON u.id=s.user_id WHERE s.digest=? AND s.expires>? AND u.active=1""",
        (digest(token), time.time()),
    ).fetchone()
    if not row:
        raise HTTPException(
            401, "Session expired or invalid", headers={"WWW-Authenticate": "Bearer"}
        )
    selected = db.execute(
        """SELECT r.role,r.facility_id,r.ambulance_id,r.manage_staff FROM session_roles s
        JOIN additional_roles r ON r.id=s.role_id WHERE s.token_digest=? AND r.user_id=?""",
        (digest(token), row["id"]),
    ).fetchone()
    if selected:
        row.update(selected)
    return row


bearer = HTTPBearer(auto_error=False)
Credential = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def optional_user(request: Request, db: DB, credentials: Credential):
    if credentials:
        return session_user(db, credentials.credentials)
    if "authorization" in request.headers:
        raise HTTPException(401, "Invalid authorization header")
    return None


Guest = Annotated[dict | None, Depends(optional_user)]


def signed_in(user: Guest):
    if not user:
        raise HTTPException(
            401, "Sign in required", headers={"WWW-Authenticate": "Bearer"}
        )
    return user


User = Annotated[dict, Depends(signed_in)]


def allow(user, *roles):
    if user["role"] not in roles:
        raise HTTPException(403, "Permission denied")


def facility_access(user, facility_id, write=False):
    if user["role"] == "admin" or (not write and user["role"] == "dispatcher"):
        return
    roles = ("hospital", "bank") if write else ("hospital", "bank", "viewer")
    allow(user, *roles)
    if user["facility_id"] != facility_id:
        raise HTTPException(403, "Outside your organization")


def audit(db, user, entity, entity_id, action, before=None, after=None):
    db.execute(
        """INSERT INTO audit(entity,entity_id,action,actor,before_state,after_state,created_at)
        VALUES(?,?,?,?,?,?,?)""",
        (
            entity,
            entity_id,
            action,
            user["id"] if user else None,
            json.dumps(before),
            json.dumps(after),
            now(),
        ),
    )


def history(rows):
    for row in rows:
        row["before"] = json.loads(row.pop("before_state"))
        row["after"] = json.loads(row.pop("after_state"))
    return rows


def notify(db, users, event, entity_id, priority="high"):
    for user_id in set(users):
        row = db.execute(
            "INSERT INTO notifications(user_id,event,entity_id,priority,created_at) VALUES(?,?,?,?,?)",
            (user_id, event, entity_id, priority, now()),
        )
        preferences = db.execute(
            "SELECT email_enabled FROM preferences WHERE user_id=?", (user_id,)
        ).fetchone()
        if os.getenv("SEHRMS_SMTP_HOST") and (
            not preferences or preferences["email_enabled"]
        ):
            db.execute("INSERT INTO email_queue(id) VALUES(?)", (row.lastrowid,))


def recipients(db, *, facility=None, ambulance=None, desk=False):
    return [
        r["id"]
        for r in db.execute(
            """SELECT id FROM users WHERE active AND
            (facility_id=:facility OR ambulance_id=:unit OR (:desk AND role='dispatcher') OR id IN (
            SELECT user_id FROM additional_roles WHERE facility_id=:facility OR ambulance_id=:unit OR (:desk AND role='dispatcher')))""",
            {"facility": facility, "unit": ambulance, "desk": desk},
        )
    ]
