import argparse
import secrets
import time
from collections import deque
from getpass import getpass
from threading import Lock

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from . import responses
from .db import (
    DB,
    Credential,
    User,
    allow,
    audit,
    db_path,
    digest,
    initialize,
    password_hash,
    record,
    session_user,
    transaction,
)
from .models import Account, Active, Credentials, Membership

router = APIRouter(tags=["Identity"])
DUMMY_HASH = password_hash(secrets.token_hex(16))


class RateLimiter:
    """Short-lived per-client counters for the single-process demo."""

    def __init__(self):
        self.lock = Lock()
        self.events = {}
        self.next_cleanup = 0

    def check(self, action, request):
        key = (action, request.client.host if request.client else "local")
        timestamp = time.monotonic()
        with self.lock:
            if timestamp >= self.next_cleanup:
                self.events = {
                    k: v for k, v in self.events.items() if v[-1] > timestamp - 60
                }
                self.next_cleanup = timestamp + 60
            queue = self.events.setdefault(key, deque())
            while queue and queue[0] <= timestamp - 60:
                queue.popleft()
            if len(queue) >= 30:
                raise HTTPException(
                    429, "Too many requests", headers={"Retry-After": "60"}
                )
            queue.append(timestamp)


@router.post("/auth/login", response_model=responses.Session)
def login(data: Credentials, request: Request, db: DB):
    request.app.state.limiter.check("login", request)
    user = db.execute("SELECT * FROM users WHERE email=?", (data.email,)).fetchone()
    stored = user["password_hash"] if user else DUMMY_HASH
    matches = secrets.compare_digest(
        password_hash(data.password, stored.split(":")[0]), stored
    )
    if not matches or not user or not user["active"]:
        audit(db, None, "auth", user["id"] if user else 0, "login_failed")
        return JSONResponse({"detail": "Invalid credentials"}, status_code=401)
    secret = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires<=?", (time.time(),))
    db.execute(
        "INSERT INTO sessions VALUES(?,?,?)",
        (digest(secret), user["id"], time.time() + 8 * 3600),
    )
    audit(db, user, "auth", user["id"], "login")
    return {"access_token": secret, "token_type": "bearer", "expires_in": 28800}


@router.get("/auth/me", response_model=responses.Identity)
def me(user: User):
    return user


@router.post("/auth/logout", status_code=204)
def logout(db: DB, user: User, credentials: Credential):
    db.execute(
        "DELETE FROM sessions WHERE digest=?", (digest(credentials.credentials),)
    )
    audit(db, user, "auth", user["id"], "logout")
    return Response(status_code=204)


def validate_membership(db, data):
    if data.manage_staff and data.role not in ("hospital", "bank"):
        raise HTTPException(422, "Staff management requires a hospital or bank role")
    if data.role in ("bank", "hospital", "viewer"):
        facility = record(
            db, "SELECT kind FROM facilities WHERE id=?", (data.facility_id,)
        )
        if data.role != "viewer" and facility["kind"] != data.role:
            raise HTTPException(422, "Facility and role must match")
    elif data.facility_id is not None:
        raise HTTPException(422, "Role does not have a facility")
    if data.role == "driver":
        record(db, "SELECT id FROM ambulances WHERE id=?", (data.ambulance_id,))
    elif data.ambulance_id is not None:
        raise HTTPException(422, "Only a driver belongs to an ambulance")


def staff_scope(user, facility, role):
    if user["role"] == "admin":
        return
    if (
        not user["manage_staff"]
        or user["facility_id"] != facility
        or role not in (user["role"], "viewer")
    ):
        raise HTTPException(403, "Staff administration is limited to your organization")


def set_manager(db, key, enabled):
    db.execute("DELETE FROM organization_admins WHERE user_id=?", (key,))
    if enabled:
        db.execute("INSERT INTO organization_admins VALUES(?)", (key,))


def provision(db, data):
    validate_membership(db, data)
    key = db.execute(
        "INSERT INTO users(email,password_hash,role,facility_id,ambulance_id) VALUES(?,?,?,?,?)",
        (
            data.email,
            password_hash(data.password),
            data.role,
            data.facility_id,
            data.ambulance_id,
        ),
    ).lastrowid
    set_manager(db, key, data.manage_staff)
    return {"id": key, **data.model_dump(exclude={"password"})}


@router.post("/users", status_code=201)
def create_user(data: Account, db: DB, user: User):
    staff_scope(user, data.facility_id, data.role)
    row = provision(db, data)
    audit(db, user, "user", row["id"], "created", after=row)
    return row


@router.patch("/users/{key}")
def active(key: int, data: Active, db: DB, user: User):
    before = record(db, "SELECT active,role,facility_id FROM users WHERE id=?", (key,))
    staff_scope(user, before["facility_id"], before["role"])
    if (
        user["role"] != "admin"
        and db.execute(
            "SELECT 1 FROM additional_roles WHERE user_id=?", (key,)
        ).fetchone()
    ):
        raise HTTPException(
            403, "Platform administrator required for multi-role accounts"
        )
    if key == user["id"] and not data.active:
        raise HTTPException(409, "Cannot deactivate current administrator")
    db.execute("UPDATE users SET active=? WHERE id=?", (data.active, key))
    if not data.active:
        db.execute("DELETE FROM sessions WHERE user_id=?", (key,))
    audit(db, user, "user", key, "active", before, data.model_dump())
    return {"id": key, **data.model_dump()}


@router.put("/users/{key}/membership")
def change_membership(key: int, data: Membership, db: DB, user: User):
    before = record(
        db, "SELECT role,facility_id,ambulance_id FROM users WHERE id=?", (key,)
    )
    staff_scope(user, before["facility_id"], before["role"])
    staff_scope(user, data.facility_id, data.role)
    if user["id"] == key:
        raise HTTPException(409, "Another administrator must change your role")
    validate_membership(db, data)
    db.execute(
        "UPDATE users SET role=?,facility_id=?,ambulance_id=? WHERE id=?",
        (data.role, data.facility_id, data.ambulance_id, key),
    )
    set_manager(db, key, data.manage_staff)
    db.execute("DELETE FROM sessions WHERE user_id=?", (key,))
    audit(db, user, "user", key, "membership", before, data.model_dump())
    return {"id": key, **data.model_dump()}


@router.get("/auth/roles")
def role_choices(db: DB, user: User):
    primary = record(
        db, "SELECT role,facility_id,ambulance_id FROM users WHERE id=?", (user["id"],)
    )
    extra = db.execute(
        "SELECT id,role,facility_id,ambulance_id FROM additional_roles WHERE user_id=? ORDER BY id",
        (user["id"],),
    ).fetchall()
    return [{"id": 0, **primary}, *extra]


@router.put("/auth/roles/{role_id}")
def select_role(role_id: int, db: DB, user: User, credentials: Credential):
    token = digest(credentials.credentials)
    db.execute("DELETE FROM session_roles WHERE token_digest=?", (token,))
    if role_id != 0:
        record(
            db,
            "SELECT id FROM additional_roles WHERE id=? AND user_id=?",
            (role_id, user["id"]),
        )
        db.execute("INSERT INTO session_roles VALUES(?,?)", (token, role_id))
    result = session_user(db, credentials.credentials)
    audit(
        db,
        user,
        "auth",
        user["id"],
        "selected_role",
        after={"role": result["role"], "facility_id": result["facility_id"]},
    )
    return result


@router.post("/users/{key}/roles", status_code=201)
def grant_role(key: int, data: Membership, db: DB, user: User):
    allow(user, "admin")
    primary = record(
        db, "SELECT role,facility_id,ambulance_id FROM users WHERE id=?", (key,)
    )
    if all(getattr(data, k) == v for k, v in primary.items()):
        raise HTTPException(409, "Account already has this role")
    validate_membership(db, data)
    role_id = db.execute(
        """INSERT INTO additional_roles(user_id,role,facility_id,ambulance_id,manage_staff)
           VALUES(?,?,?,?,?)""",
        (key, data.role, data.facility_id, data.ambulance_id, data.manage_staff),
    ).lastrowid
    audit(db, user, "user", key, "role_granted", after=data.model_dump())
    return {"id": role_id, **data.model_dump()}


@router.delete("/users/{key}/roles/{role_id}", status_code=204)
def revoke_role(key: int, role_id: int, db: DB, user: User):
    allow(user, "admin")
    row = record(
        db, "SELECT * FROM additional_roles WHERE id=? AND user_id=?", (role_id, key)
    )
    db.execute(
        "DELETE FROM sessions WHERE digest IN (SELECT token_digest FROM session_roles WHERE role_id=?)",
        (role_id,),
    )
    db.execute("DELETE FROM additional_roles WHERE id=?", (role_id,))
    audit(db, user, "user", key, "role_revoked", before=row)
    return Response(status_code=204)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Create the first administrator in an empty installation"
    )
    parser.add_argument("email")
    args = parser.parse_args()
    account = Account(
        role="admin", email=args.email, password=getpass("Administrator password: ")
    )
    path = db_path()
    initialize(path)
    with transaction(path, write=True) as db:
        if db.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
            parser.exit(1, "An administrator already exists\n")
        row = provision(db, account)
        audit(db, None, "user", row["id"], "bootstrap", after=row)
