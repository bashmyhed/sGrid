import asyncio
import json
from collections import Counter
from datetime import date, datetime

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from . import responses
from .db import (
    DB,
    Credential,
    Guest,
    User,
    allow,
    history,
    now,
    record,
    session_user,
    transaction,
)
from .incidents import CLOSED, visible
from .models import Preferences
from .resources import stocks, visible_units

router = APIRouter(tags=["Map, notifications and reporting"])


def markers(db, user):
    facilities = db.execute(
        "SELECT id,kind,name,latitude,longitude FROM facilities ORDER BY id"
    ).fetchall()
    scope = None
    if user and user["role"] == "driver":
        scope = {
            r["hospital_id"]
            for r in db.execute(
                "SELECT hospital_id,status FROM incidents WHERE ambulance_id=?",
                (user["ambulance_id"],),
            )
            if r["status"] not in CLOSED
        }
    elif user and user["role"] == "bank":
        scope = {user["facility_id"]} | {
            r["requester_id"]
            for r in db.execute(
                "SELECT requester_id FROM requests WHERE supplier_id=? AND status IN ('pending','approved')",
                (user["facility_id"],),
            )
        }
    result = []
    for facility in facilities:
        if scope is not None and facility["id"] not in scope:
            continue
        items = stocks(db, facility["id"])
        count = sum(
            r["available"]
            for r in items
            if (
                r["item"] == "general"
                or (r["component"] and r["expires"] >= date.today().isoformat())
            )
        )
        facility["availability"] = (
            "full" if count == 0 else "limited" if count <= 2 else "available"
        )
        facility["updated_at"] = max((r["updated_at"] for r in items), default=None)
        result.append(facility)
    if user and user["role"] not in ("citizen", "bank"):
        for row in visible_units(db, user):
            result.append(
                {k: row[k] for k in ("id", "latitude", "longitude", "name", "status")}
                | {"kind": "ambulance"}
            )
        for row in db.execute("SELECT * FROM incidents"):
            if row["status"] not in CLOSED and visible(user, row):
                result.append(
                    {k: row[k] for k in ("id", "latitude", "longitude", "status")}
                    | {"kind": "incident"}
                )
    return result


@router.get(
    "/map",
    response_model=list[responses.PublicFacility | responses.MovingMarker],
    response_model_exclude_unset=True,
)
def map_data(db: DB, user: Guest):
    return markers(db, user)


@router.get("/notifications", response_model=list[responses.Notification])
def inbox(db: DB, user: User):
    return db.execute(
        "SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC", (user["id"],)
    ).fetchall()


@router.post("/notifications/{key}/ack")
def acknowledge(key: int, db: DB, user: User):
    row = record(
        db, "SELECT * FROM notifications WHERE id=? AND user_id=?", (key, user["id"])
    )
    if not row["acknowledged_at"]:
        db.execute(
            "UPDATE notifications SET acknowledged_at=? WHERE id=?", (now(), key)
        )
    return record(db, "SELECT * FROM notifications WHERE id=?", (key,))


@router.put("/notifications/preferences")
def notification_preferences(data: Preferences, user: User, db: DB):
    db.execute(
        "INSERT INTO preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET email_enabled=excluded.email_enabled",
        (user["id"], data.email_enabled),
    )
    return data


@router.get("/notifications/delivery")
def delivery(db: DB, user: User):
    return db.execute(
        """SELECT n.id,n.created_at,n.acknowledged_at,q.state AS email_state,q.attempts
        FROM notifications n LEFT JOIN email_queue q ON q.id=n.id
        WHERE n.user_id=? OR ? ORDER BY n.id DESC""",
        (user["id"], user["role"] == "admin"),
    ).fetchall()


@router.get("/audit", response_model=list[responses.AuditEntry])
def audit_log(db: DB, user: User, entity: str | None = None):
    allow(user, "admin")
    return history(
        db.execute(
            "SELECT * FROM audit WHERE (? IS NULL OR entity=?) ORDER BY id DESC",
            (entity, entity),
        ).fetchall()
    )


@router.get("/analytics", response_model=responses.Analytics)
def analytics(db: DB, user: User):
    allow(user, "admin", "dispatcher", "hospital", "bank", "driver", "viewer")
    global_scope = user["role"] in ("admin", "dispatcher")
    rows = db.execute(
        """SELECT * FROM incidents WHERE ? OR hospital_id=? OR bank_id=? OR ambulance_id=?""",
        (global_scope, user["facility_id"], user["facility_id"], user["ambulance_id"]),
    ).fetchall()
    response_times = []
    demand, heatmap, blood = Counter(), Counter(), Counter()
    for row in rows:
        demand[row["created_at"][:10]] += 1
        heatmap[f"{row['latitude']:.1f},{row['longitude']:.1f}"] += 1
        if row["blood_group"]:
            blood[row["blood_group"]] += row["units"]
        arrival = db.execute(
            "SELECT min(created_at) AS stamp FROM audit WHERE entity='incident' AND entity_id=? AND action='on_scene'",
            (row["id"],),
        ).fetchone()["stamp"]
        if arrival:
            response_times.append(
                (
                    datetime.fromisoformat(arrival)
                    - datetime.fromisoformat(row["created_at"])
                ).total_seconds()
            )
    changes = db.execute(
        """SELECT created_at,action,after_state,before_state FROM audit WHERE entity='inventory'
                         AND (? OR json_extract(after_state,'$.facility_id')=?) ORDER BY id""",
        (global_scope, user["facility_id"]),
    ).fetchall()
    occupancy, issued = {}, Counter()
    for event in changes:
        row = json.loads(event["after_state"])
        if row["component"]:
            if event["action"] == "fulfilled":
                issued[row["item"]] += (
                    json.loads(event["before_state"])["total"] - row["total"]
                )
        else:
            key = (event["created_at"][:10], row["facility_id"], row["item"])
            occupancy[key] = {
                "day": key[0],
                "facility_id": key[1],
                "item": key[2],
                "occupied": row["occupied"],
                "total": row["total"],
            }
    delivery = db.execute(
        """SELECT count(*) AS delivered,count(acknowledged_at) AS acknowledged
        FROM notifications WHERE ? OR user_id=?""",
        (global_scope, user["id"]),
    ).fetchone()
    return {
        "incidents_by_type": dict(Counter(row["kind"] for row in rows)),
        "incidents_by_status": dict(Counter(row["status"] for row in rows)),
        "average_response_seconds": sum(response_times) / len(response_times)
        if response_times
        else None,
        "demand_by_day": dict(demand),
        "heatmap": dict(heatmap),
        "occupancy_trend": list(occupancy.values()),
        "blood_units_requested": dict(blood),
        "blood_units_issued": dict(issued),
        "in_app_delivery": delivery,
    }


def live_scope(db, user, event):
    entity, key = event["entity"], event["entity_id"]
    if (
        entity == "ambulance"
        and event["action"] in ("registered", "duty")
        and (not user or user["role"] == "citizen")
    ):
        return {"type": "refresh", "entity": "public_summary"}
    if entity == "inventory":
        row = json.loads(event["after_state"])
        if not user or user["role"] == "citizen":
            return {"type": "refresh", "entity": "public_availability"}
        if (
            user["role"] in ("dispatcher", "admin")
            or user["facility_id"] == row["facility_id"]
        ):
            return {
                "type": "refresh",
                "entity": "inventory",
                "entity_id": row["facility_id"],
            }
    if not user or entity not in ("incident", "ambulance", "request", "facility"):
        return None
    permitted = user["role"] in ("dispatcher", "admin")
    if entity == "incident":
        row = json.loads(event["after_state"])
        permitted |= visible(user, row)
    elif entity == "ambulance":
        permitted |= any(row["id"] == key for row in visible_units(db, user))
    elif entity == "request":
        row = json.loads(event["after_state"])
        permitted |= user["facility_id"] in (row["requester_id"], row["supplier_id"])
    if permitted:
        return {"type": "refresh", "entity": entity, "entity_id": key}
    return None


def updates(path, token, cursor, inbox_cursor):
    with transaction(path) as db:
        user = session_user(db, token) if token else None
        events = db.execute(
            "SELECT * FROM audit WHERE id>? ORDER BY id LIMIT 100", (cursor,)
        ).fetchall()
        messages = []
        for event in events:
            cursor = event["id"]
            message = live_scope(db, user, event)
            if message and message not in messages:
                messages.append(message)
        if user:
            notes = db.execute(
                "SELECT id FROM notifications WHERE user_id=? AND id>? ORDER BY id LIMIT 100",
                (user["id"], inbox_cursor),
            ).fetchall()
            if notes:
                inbox_cursor = notes[-1]["id"]
                messages.append({"type": "refresh", "entity": "notifications"})
        return cursor, inbox_cursor, messages


def stream_start(path, token):
    with transaction(path) as db:
        db.execute("BEGIN")
        if token:
            session_user(db, token)
        cursor = db.execute("SELECT coalesce(max(id),0) AS id FROM audit").fetchone()[
            "id"
        ]
        inbox_cursor = db.execute(
            "SELECT coalesce(max(id),0) AS id FROM notifications"
        ).fetchone()["id"]
        return cursor, inbox_cursor


@router.get("/events", response_class=StreamingResponse)
def events(request: Request, user: Guest, credentials: Credential):
    path = request.app.state.database
    token = credentials.credentials if credentials else None
    start = stream_start(path, token)

    async def generate():
        cursor, inbox_cursor = start
        yield 'data: {"type":"ready"}\n\n'
        ticks = 0
        while not await request.is_disconnected():
            try:
                cursor, inbox_cursor, messages = await asyncio.to_thread(
                    updates, path, token, cursor, inbox_cursor
                )
            except HTTPException:
                return
            for msg in messages:
                yield "data: " + json.dumps(msg) + "\n\n"
            ticks += 1
            if ticks % 30 == 0:
                yield ": heartbeat\n\n"
            await asyncio.sleep(0.5)

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store"},
    )


@router.websocket("/live")
async def live(ws: WebSocket):
    path = ws.app.state.database
    header = ws.headers.get("Authorization", "")
    protocol = (
        "sehrms.session" if "sehrms.session" in ws.scope["subprotocols"] else None
    )
    await ws.accept(subprotocol=protocol)
    try:
        token = None
        if header:
            scheme, _, token = header.partition(" ")
            if scheme.lower() != "bearer" or not token:
                raise HTTPException(401)
        elif protocol:
            token = await asyncio.wait_for(ws.receive_text(), timeout=5)
            if not token or len(token) > 256:
                raise HTTPException(401)
        cursor, inbox_cursor = stream_start(path, token)
        await ws.send_json({"type": "ready"})
        while True:
            cursor, inbox_cursor, messages = await asyncio.to_thread(
                updates, path, token, cursor, inbox_cursor
            )
            for msg in messages:
                await ws.send_json(msg)
            try:
                packet = await asyncio.wait_for(ws.receive(), timeout=0.5)
                if packet["type"] == "websocket.disconnect":
                    return
                # The stream is server-driven after authentication.
                await ws.close(code=1003)
                return
            except TimeoutError:
                pass
    except (HTTPException, TimeoutError):
        await ws.close(code=1008)
    except WebSocketDisconnect:
        pass
