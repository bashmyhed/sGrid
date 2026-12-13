import secrets
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Request

from . import responses
from .db import (
    DB,
    Guest,
    User,
    allow,
    audit,
    digest,
    history,
    notify,
    now,
    recipients,
    record,
)
from .models import Assignment, Destination, Incident, Point, Stage, Triage
from .resources import distance, find, reserve, settle

router = APIRouter(tags=["Incidents and dispatch"])
CLOSED = {"resolved", "cancelled", "unreachable", "resolved_on_scene"}


def incident(db, key):
    row = record(db, "SELECT * FROM incidents WHERE id=?", (key,))
    del row["tracking_hash"]
    return row


def visible(user, row):
    if user["role"] in ("dispatcher", "admin"):
        return True
    if user["id"] == row["reporter_id"] and user["role"] != "citizen":
        return True
    if row["status"] in CLOSED:
        return False
    return bool(
        (user["ambulance_id"] and user["ambulance_id"] == row["ambulance_id"])
        or (user["facility_id"] and user["facility_id"] == row["hospital_id"])
    )


def authorized_incident(db, key, user):
    row = incident(db, key)
    if not visible(user, row):
        raise HTTPException(404, "Record not found")
    return row


def announce(db, user, before, after, action):
    key = after["id"]
    audit(db, user, "incident", key, action, before, after)
    targets = recipients(
        db, facility=after["hospital_id"], ambulance=after["ambulance_id"], desk=True
    )
    if after["bank_id"]:
        targets += recipients(db, facility=after["bank_id"])
    if after["reporter_id"]:
        targets.append(after["reporter_id"])
    notify(db, targets, "incident_" + action, key)


@router.post("/incidents", status_code=201, response_model=responses.Receipt)
def report(data: Incident, request: Request, db: DB, user: Guest):
    if user:
        allow(user, "admin", "dispatcher", "driver", "hospital", "citizen")
    if not user or user["role"] == "citizen":
        request.app.state.limiter.check("report", request)
    secret = secrets.token_urlsafe(32)
    params = {
        **data.model_dump(),
        "token": digest(secret),
        "stamp": now(),
        "source": user["role"] if user else "public",
        "actor": user["id"] if user else None,
    }
    key = db.execute(
        """INSERT INTO incidents(tracking_hash,source,reporter_id,kind,priority,description,
        latitude,longitude,bed,equipment,needs_ambulance,unit_type,blood_group,component,units,created_at)
        VALUES(:token,:source,:actor,:kind,:priority,:description,:latitude,:longitude,:bed,:equipment,
        :needs_ambulance,:unit_type,:blood_group,:component,:units,:stamp)""",
        params,
    ).lastrowid
    row = incident(db, key)
    announce(db, user, None, row, "reported")
    return {"id": key, "status": "reported", "tracking_token": secret}


@router.get("/incidents/{key}/status", response_model=responses.ReportStatus)
def report_status(
    key: int, db: DB, token: Annotated[str, Header(alias="X-Report-Token")]
):
    return record(
        db,
        "SELECT id,status FROM incidents WHERE id=? AND tracking_hash=?",
        (key, digest(token)),
    )


@router.put("/incidents/{key}/location")
def correct_location(
    key: int,
    data: Point,
    db: DB,
    user: Guest,
    token: Annotated[str | None, Header(alias="X-Report-Token")] = None,
):
    if not user or user["role"] not in ("dispatcher", "admin"):
        record(
            db,
            "SELECT id FROM incidents WHERE id=? AND tracking_hash=?",
            (key, digest(token or "")),
        )
    before = incident(db, key)
    if before["status"] not in ("reported", "triaged"):
        raise HTTPException(
            409, "Contact dispatch to change the scene after assignment"
        )
    db.execute(
        "UPDATE incidents SET latitude=?,longitude=? WHERE id=?",
        (data.latitude, data.longitude, key),
    )
    announce(db, user, before, incident(db, key), "location_corrected")
    return {"id": key, **data.model_dump()}


@router.get("/incidents", response_model=list[responses.Case])
def incidents(db: DB, user: User):
    allow(user, "admin", "dispatcher", "driver", "hospital", "viewer")
    result = []
    for row in db.execute("SELECT * FROM incidents ORDER BY id DESC"):
        if visible(user, row):
            del row["tracking_hash"]
            result.append(row)
    return result


@router.get("/incidents/{key}")
def details(key: int, db: DB, user: User):
    return authorized_incident(db, key, user)


@router.get("/incidents/{key}/timeline")
def timeline(key: int, db: DB, user: User):
    authorized_incident(db, key, user)
    return history(
        db.execute(
            "SELECT * FROM audit WHERE entity='incident' AND entity_id=? ORDER BY id",
            (key,),
        ).fetchall()
    )


@router.patch("/incidents/{key}/triage")
def triage(key: int, data: Triage, db: DB, user: User):
    allow(user, "dispatcher", "admin")
    row = incident(db, key)
    if row["status"] not in ("reported", "triaged"):
        raise HTTPException(409, "Triage must precede assignment")
    fields = data.model_dump(exclude_unset=True, exclude={"reason"})
    if fields:
        assignments = ", ".join(f"{field}=?" for field in fields)
        db.execute(
            f"UPDATE incidents SET {assignments},status='triaged' WHERE id=?",
            (*fields.values(), key),
        )
    after = incident(db, key)
    announce(db, user, row, {**after, "triage_reason": data.reason}, "triaged")
    return after


def requirements(row):
    return [(row[field], "", 1) for field in ("bed", "equipment") if row[field]]


@router.get("/incidents/{key}/matches", response_model=responses.Matches)
def matches(key: int, db: DB, user: User):
    allow(user, "dispatcher", "admin")
    row = incident(db, key)
    return recommendations(db, row)


def recommendations(db, row):
    lat, lon = row["latitude"], row["longitude"]
    units = []
    if row["needs_ambulance"]:
        for unit in db.execute(
            "SELECT * FROM ambulances WHERE status='idle' AND (? IS NULL OR unit_type=?)",
            (row["unit_type"], row["unit_type"]),
        ):
            units.append({**unit, "distance_km": round(distance(lat, lon, unit), 3)})
    banks = []
    if row["blood_group"]:
        banks = find(
            db, "bank", lat, lon, [(row["blood_group"], row["component"], row["units"])]
        )
    return {
        "ambulances": sorted(units, key=lambda u: (u["distance_km"], u["id"])),
        "hospitals": find(db, "hospital", lat, lon, requirements(row)),
        "blood_banks": banks,
    }


def unit_status(db, user, key, status):
    if not key:
        return
    before = record(db, "SELECT status FROM ambulances WHERE id=?", (key,))
    db.execute(
        "UPDATE ambulances SET status=?,updated_at=? WHERE id=?", (status, now(), key)
    )
    if status == "dispatched":
        db.execute(
            "UPDATE ambulances SET tracking_since=?,last_fix=NULL WHERE id=?",
            (now(), key),
        )
    if status == "idle":
        db.execute(
            "UPDATE ambulances SET latitude=base_latitude,longitude=base_longitude,tracking_since=NULL,last_fix=NULL WHERE id=?",
            (key,),
        )
    audit(db, user, "ambulance", key, "status", before, {"status": status})


def allocate(db, user, row, data):
    choices = recommendations(db, row)
    ranked = {kind: [c["id"] for c in options] for kind, options in choices.items()}
    overrides = [
        kind
        for kind, key in (
            ("ambulances", data.ambulance_id),
            ("hospitals", data.hospital_id),
            ("blood_banks", data.bank_id),
        )
        if key and ranked[kind] and key in ranked[kind] and key != ranked[kind][0]
    ]
    if overrides and not data.reason.strip():
        raise HTTPException(
            422, "Give a reason for overriding the nearest suitable resource"
        )
    audit(
        db,
        user,
        "dispatch",
        row["id"],
        "decision",
        after={
            "ranked_by_distance": ranked,
            "assignment": data.model_dump(),
            "overrides": overrides,
        },
    )
    if bool(row["needs_ambulance"]) != bool(data.ambulance_id):
        raise HTTPException(409, "Assignment must match ambulance requirement")
    if data.ambulance_id:
        unit = record(db, "SELECT * FROM ambulances WHERE id=?", (data.ambulance_id,))
        if unit["status"] != "idle" or (
            row["unit_type"] and row["unit_type"] != unit["unit_type"]
        ):
            raise HTTPException(409, "Ambulance unavailable or unsuitable")
        unit_status(db, user, data.ambulance_id, "dispatched")
    if data.hospital_id:
        record(
            db,
            "SELECT id FROM facilities WHERE id=? AND kind='hospital'",
            (data.hospital_id,),
        )
    for item, component, units in requirements(row):
        reserve(db, user, data.hospital_id, item, component, units, incident=row["id"])
    if bool(row["blood_group"]) != bool(data.bank_id):
        raise HTTPException(409, "Assignment must match blood requirement")
    if data.bank_id:
        reserve(
            db,
            user,
            data.bank_id,
            row["blood_group"],
            row["component"],
            row["units"],
            incident=row["id"],
        )
    db.execute(
        "UPDATE incidents SET status='assigned',ambulance_id=?,hospital_id=?,bank_id=? WHERE id=?",
        (data.ambulance_id, data.hospital_id, data.bank_id, row["id"]),
    )


@router.post("/incidents/{key}/assign", response_model=responses.Case)
def assign(key: int, data: Assignment, db: DB, user: User):
    allow(user, "dispatcher", "admin")
    row = incident(db, key)
    if row["status"] != "triaged":
        raise HTTPException(409, "Triage the incident before assignment")
    allocate(db, user, row, data)
    after = incident(db, key)
    announce(db, user, row, after, "assigned")
    return after


@router.put("/incidents/{key}/assignment")
def reassign(key: int, data: Assignment, db: DB, user: User):
    allow(user, "dispatcher", "admin")
    row = incident(db, key)
    if row["status"] != "assigned":
        raise HTTPException(
            409, "Only an assignment awaiting departure may be replaced"
        )
    settle(db, user, incident=key)
    unit_status(db, user, row["ambulance_id"], "idle")
    allocate(db, user, row, data)
    after = incident(db, key)
    notify(
        db,
        recipients(db, facility=row["hospital_id"], ambulance=row["ambulance_id"]),
        "assignment_replaced",
        key,
    )
    announce(db, user, row, after, "reassigned")
    return after


@router.put("/incidents/{key}/destination")
def destination(key: int, data: Destination, db: DB, user: User):
    allow(user, "dispatcher", "admin")
    before = incident(db, key)
    if before["status"] not in ("assigned", "en_route", "on_scene", "transporting"):
        raise HTTPException(
            409, "Destination changes require an active response before arrival"
        )
    record(
        db,
        "SELECT id FROM facilities WHERE id=? AND kind='hospital'",
        (data.hospital_id,),
    )
    if before["hospital_id"]:
        settle(db, user, incident=key, facility=before["hospital_id"])
    needs = {**before, **data.model_dump(exclude_unset=True)}
    for item, component, units in requirements(needs):
        reserve(db, user, data.hospital_id, item, component, units, incident=key)
    db.execute(
        "UPDATE incidents SET hospital_id=?,bed=?,equipment=? WHERE id=?",
        (data.hospital_id, needs["bed"], needs["equipment"], key),
    )
    after = incident(db, key)
    if before["hospital_id"] and before["hospital_id"] != data.hospital_id:
        notify(
            db,
            recipients(db, facility=before["hospital_id"]),
            "destination_replaced",
            key,
        )
    announce(db, user, before, {**after, "reason": data.reason}, "destination_changed")
    return after


NEXT = {
    "assigned": "en_route",
    "en_route": "on_scene",
    "on_scene": "transporting",
    "transporting": "at_hospital",
    "at_hospital": "handover",
    "handover": "resolved",
}


@router.patch("/incidents/{key}/status", response_model=responses.Case)
def progress(key: int, data: Stage, db: DB, user: User):
    row = authorized_incident(db, key, user)
    allow(user, "dispatcher", "admin", "driver", "hospital")
    previous, stage = row["status"], data.status
    if user["role"] == "driver" and (
        not row["ambulance_id"] or row["ambulance_id"] != user["ambulance_id"]
    ):
        raise HTTPException(403, "Only the assigned crew may update the response")
    if user["role"] == "hospital" and (
        row["hospital_id"] != user["facility_id"] or stage != "handover"
    ):
        raise HTTPException(403, "The destination hospital may confirm handover")
    valid = {NEXT.get(previous)}
    if previous not in CLOSED | {"handover"}:
        valid.add("cancelled")
    if previous in ("en_route", "on_scene"):
        valid.add("unreachable")
    if previous == "on_scene":
        valid.add("resolved_on_scene")
        if not row["hospital_id"]:
            valid.discard("transporting")
    if previous == "assigned" and not row["ambulance_id"]:
        valid = {"handover", "cancelled"}
    if stage not in valid:
        raise HTTPException(409, "Invalid incident transition")
    if stage == "handover":
        settle(db, user, incident=key, consume=True)
    if stage in CLOSED:
        settle(db, user, incident=key)
        unit_status(db, user, row["ambulance_id"], "idle")
    else:
        unit_status(
            db, user, row["ambulance_id"], "returning" if stage == "handover" else stage
        )
    db.execute("UPDATE incidents SET status=? WHERE id=?", (stage, key))
    after = incident(db, key)
    announce(db, user, row, after, stage)
    return after
