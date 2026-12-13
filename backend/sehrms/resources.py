from datetime import UTC, date, datetime
from math import asin, cos, radians, sin, sqrt
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from . import responses
from .db import (
    DB,
    User,
    allow,
    audit,
    facility_access,
    history,
    notify,
    now,
    recipients,
    record,
)
from .models import (
    BEDS,
    GROUPS,
    BankSearch,
    Decision,
    DriverFix,
    Duty,
    Facility,
    HospitalSearch,
    Inventory,
    ResourceRequest,
    Unit,
)

router = APIRouter(tags=["Resources"])
STOCK = """SELECT lots.*,CASE WHEN expires!='' AND expires<date('now','localtime') THEN 0
           ELSE total-occupied-reserved END AS available FROM
           (SELECT i.*,coalesce((SELECT sum(h.units) FROM holds h WHERE h.inventory_id=i.id),0) AS reserved
            FROM inventory i) AS lots"""


def stocks(db, facility):
    return db.execute(
        STOCK + " WHERE facility_id=? ORDER BY expires,id", (facility,)
    ).fetchall()


def stock(db, row_id):
    return record(db, STOCK + " WHERE id=?", (row_id,))


def distance(lat, lon, other):
    dlat = radians(other["latitude"] - lat)
    dlon = radians(other["longitude"] - lon)
    a = (
        sin(dlat / 2) ** 2
        + cos(radians(lat)) * cos(radians(other["latitude"])) * sin(dlon / 2) ** 2
    )
    return 12742 * asin(sqrt(min(1, max(0, a))))


def candidates(db, facility, item, component):
    return db.execute(
        STOCK
        + """ WHERE facility_id=? AND item=? AND component=?
        AND (expires='' OR expires>=?) ORDER BY expires,id""",
        (facility, item, component, date.today().isoformat()),
    ).fetchall()


def available(db, facility, item, component=""):
    return sum(row["available"] for row in candidates(db, facility, item, component))


def find(db, kind, lat, lon, requirements, radius=20020):
    rows = []
    for facility in db.execute("SELECT * FROM facilities WHERE kind=?", (kind,)):
        km = distance(lat, lon, facility)
        if km > radius:
            continue
        amounts = [
            available(db, facility["id"], item, component)
            for item, component, units in requirements
        ]
        if any(amount < req[2] for amount, req in zip(amounts, requirements)):
            continue
        updated = db.execute(
            "SELECT max(updated_at) AS stamp FROM inventory WHERE facility_id=?",
            (facility["id"],),
        ).fetchone()["stamp"]
        rows.append(
            {
                "id": facility["id"],
                "name": facility["name"],
                "latitude": facility["latitude"],
                "longitude": facility["longitude"],
                "distance_km": round(km, 3),
                "updated_at": updated,
                "availability": "limited"
                if amounts and min(amounts) <= 2
                else "available",
            }
        )
    return sorted(rows, key=lambda r: (r["distance_km"], r["id"]))


@router.get("/public/hospitals", response_model=list[responses.FinderResult])
def hospitals(query: Annotated[HospitalSearch, Query()], db: DB):
    return find(
        db,
        "hospital",
        query.latitude,
        query.longitude,
        [(query.bed, "", 1)],
        query.radius_km,
    )


@router.get("/public/blood-banks", response_model=list[responses.FinderResult])
def banks(query: Annotated[BankSearch, Query()], db: DB):
    return find(
        db,
        "bank",
        query.latitude,
        query.longitude,
        [(query.group, query.component, 1)],
        query.radius_km,
    )


@router.post("/facilities", status_code=201)
def register_facility(data: Facility, db: DB, user: User):
    allow(user, "admin")
    new = db.execute(
        """INSERT INTO facilities(kind,name,latitude,longitude,address,contact)
        VALUES(:kind,:name,:latitude,:longitude,:address,:contact)""",
        data.model_dump(),
    ).lastrowid
    audit(db, user, "facility", new, "registered", after=data.model_dump())
    return {"id": new, **data.model_dump()}


@router.get("/facilities/{facility_id}/inventory", response_model=list[responses.Stock])
def inventory(facility_id: int, db: DB, user: User):
    facility_access(user, facility_id)
    record(db, "SELECT id FROM facilities WHERE id=?", (facility_id,))
    return stocks(db, facility_id)


def check_item(kind, item, component):
    if (item in GROUPS) != (kind == "bank") or (component and kind != "bank"):
        raise HTTPException(422, "Item or component does not belong to this facility")
    return (component or "whole") if kind == "bank" else ""


def inventory_change(db, user, previous, current, action):
    audit(db, user, "inventory", current["id"], action, previous, current)
    if current["item"] in GROUPS and current["expires"] >= date.today().isoformat():
        left = available(
            db, current["facility_id"], current["item"], current["component"]
        )
        if left <= 2:
            notify(
                db,
                recipients(db, facility=current["facility_id"]),
                "low_stock",
                current["id"],
            )


@router.put("/facilities/{facility_id}/inventory", response_model=responses.Stock)
def update_inventory(facility_id: int, data: Inventory, db: DB, user: User):
    facility_access(user, facility_id, write=True)
    facility = record(db, "SELECT * FROM facilities WHERE id=?", (facility_id,))
    component = check_item(facility["kind"], data.item, data.component)
    if bool(data.expires) != bool(component) or data.occupied > data.total:
        raise HTTPException(
            422, "Blood lots require expiry and occupied must fit total"
        )
    key = (
        facility_id,
        data.item,
        component,
        data.expires.isoformat() if data.expires else "",
    )
    previous = db.execute(
        STOCK + " WHERE facility_id=? AND item=? AND component=? AND expires=?", key
    ).fetchone()
    if data.version != (previous["version"] if previous else 0):
        raise HTTPException(409, "Inventory changed. Read current version and retry")
    if previous:
        held = previous["reserved"]
        if data.total - data.occupied < held:
            raise HTTPException(409, "Capacity is reserved")
        row_id = previous["id"]
        db.execute(
            "UPDATE inventory SET total=?,occupied=?,version=version+1,updated_at=? WHERE id=?",
            (data.total, data.occupied, now(), row_id),
        )
    else:
        row_id = db.execute(
            """INSERT INTO inventory(facility_id,item,component,expires,total,occupied,updated_at)
                    VALUES(?,?,?,?,?,?,?)""",
            (*key, data.total, data.occupied, now()),
        ).lastrowid
    current = stock(db, row_id)
    inventory_change(db, user, previous, current, "counted")
    return current


def reserve(db, user, facility, item, component, units, *, incident=None, request=None):
    remaining = units
    for row in candidates(db, facility, item, component):
        count = min(remaining, row["available"])
        if count:
            db.execute(
                "INSERT INTO holds(inventory_id,units,incident_id,request_id) VALUES(?,?,?,?)",
                (row["id"], count, incident, request),
            )
            db.execute(
                "UPDATE inventory SET version=version+1,updated_at=? WHERE id=?",
                (now(), row["id"]),
            )
            inventory_change(db, user, row, stock(db, row["id"]), "reserved")
            remaining -= count
        if not remaining:
            return
    raise HTTPException(409, "Insufficient available inventory")


def settle(
    db,
    user,
    *,
    incident=None,
    request=None,
    consume=False,
    destination=None,
    limit=None,
    facility=None,
):
    holds = db.execute(
        "SELECT h.rowid,h.* FROM holds h JOIN inventory i ON i.id=h.inventory_id WHERE (h.incident_id=? OR h.request_id=?) AND (? IS NULL OR i.facility_id=?) ORDER BY i.expires,h.rowid",
        (incident, request, facility, facility),
    ).fetchall()
    for hold in holds:
        row = stock(db, hold["inventory_id"])
        units = hold["units"] if limit is None else min(limit, hold["units"])
        if not units:
            break
        if limit is not None:
            limit -= units
        total, occupied = row["total"], row["occupied"]
        if consume:
            if row["expires"] and row["expires"] < date.today().isoformat():
                raise HTTPException(
                    409, "Reserved blood expired. Cancel and request fresh stock"
                )
            if row["item"] in BEDS or (incident and row["item"] not in GROUPS):
                occupied += units
            else:
                total -= units
                if destination and (
                    row["item"] not in GROUPS or destination["kind"] == "bank"
                ):
                    key = (
                        destination["id"],
                        row["item"],
                        row["component"],
                        row["expires"],
                    )
                    before = db.execute(
                        STOCK
                        + " WHERE facility_id=? AND item=? AND component=? AND expires=?",
                        key,
                    ).fetchone()
                    db.execute(
                        """INSERT INTO inventory(facility_id,item,component,expires,total,occupied,updated_at)
                        VALUES(?,?,?,?,?,0,?) ON CONFLICT(facility_id,item,component,expires) DO UPDATE SET
                        total=total+excluded.total,version=version+1,updated_at=excluded.updated_at""",
                        (*key, units, now()),
                    )
                    after = record(
                        db,
                        STOCK
                        + " WHERE facility_id=? AND item=? AND component=? AND expires=?",
                        key,
                    )
                    inventory_change(db, user, before, after, "received")
        if units == hold["units"]:
            db.execute("DELETE FROM holds WHERE rowid=?", (hold["rowid"],))
        else:
            db.execute(
                "UPDATE holds SET units=units-? WHERE rowid=?", (units, hold["rowid"])
            )
        db.execute(
            "UPDATE inventory SET total=?,occupied=?,version=version+1,updated_at=? WHERE id=?",
            (total, occupied, now(), row["id"]),
        )
        inventory_change(
            db, user, row, stock(db, row["id"]), "fulfilled" if consume else "released"
        )


@router.post("/requests", status_code=201, response_model=responses.SupplyOrder)
def create_request(data: ResourceRequest, db: DB, user: User):
    allow(user, "hospital", "bank")
    source = record(db, "SELECT * FROM facilities WHERE id=?", (data.supplier_id,))
    if source["id"] == user["facility_id"] or (
        user["role"] == "bank" and source["kind"] != "bank"
    ):
        raise HTTPException(422, "Invalid supplier")
    component = check_item(source["kind"], data.item, data.component)
    key = db.execute(
        """INSERT INTO requests(requester_id,supplier_id,item,component,units,urgency,reason,created_at)
        VALUES(?,?,?,?,?,?,?,?)""",
        (
            user["facility_id"],
            source["id"],
            data.item,
            component,
            data.units,
            data.urgency,
            data.reason,
            now(),
        ),
    ).lastrowid
    row = record(db, "SELECT * FROM requests WHERE id=?", (key,))
    audit(db, user, "request", key, "requested", after=row)
    notify(db, recipients(db, facility=source["id"]), "resource_requested", key)
    return row


@router.get("/requests", response_model=list[responses.SupplyOrder])
def list_requests(db: DB, user: User):
    allow(user, "admin", "dispatcher", "hospital", "bank", "viewer")
    return db.execute(
        """SELECT * FROM requests WHERE ? OR requester_id=? OR supplier_id=? ORDER BY id DESC""",
        (
            user["role"] in ("admin", "dispatcher"),
            user["facility_id"],
            user["facility_id"],
        ),
    ).fetchall()


@router.patch("/requests/{request_id}", response_model=responses.SupplyOrder)
def decide(request_id: int, data: Decision, db: DB, user: User):
    row = record(db, "SELECT * FROM requests WHERE id=?", (request_id,))
    facility_access(
        user,
        row["requester_id"] if data.status == "cancelled" else row["supplier_id"],
        write=True,
    )
    valid = {
        "pending": {"approved", "declined", "cancelled", "expired"},
        "approved": {"fulfilled", "partially_fulfilled", "cancelled", "expired"},
        "partially_fulfilled": {
            "fulfilled",
            "partially_fulfilled",
            "cancelled",
            "expired",
        },
    }
    if data.status not in valid.get(row["status"], set()):
        raise HTTPException(409, "Invalid request transition")
    fulfilled = row["fulfilled_units"]
    if data.fulfilled_units is not None and data.status != "partially_fulfilled":
        raise HTTPException(422, "Specify cumulative units only for partial fulfilment")
    if data.status == "partially_fulfilled":
        if data.fulfilled_units is None:
            raise HTTPException(422, "Cumulative fulfilled units required")
        if not fulfilled < data.fulfilled_units < row["units"]:
            raise HTTPException(
                409, "Cumulative units must increase and leave an outstanding balance"
            )
        fulfilled = data.fulfilled_units
    elif data.status == "fulfilled":
        fulfilled = row["units"]
    if data.status == "approved":
        reserve(
            db,
            user,
            row["supplier_id"],
            row["item"],
            row["component"],
            row["units"],
            request=request_id,
        )
    elif row["status"] in ("approved", "partially_fulfilled"):
        dest = record(db, "SELECT * FROM facilities WHERE id=?", (row["requester_id"],))
        settle(
            db,
            user,
            request=request_id,
            consume=data.status in ("fulfilled", "partially_fulfilled"),
            limit=fulfilled - row["fulfilled_units"]
            if data.status == "partially_fulfilled"
            else None,
            destination=dest,
        )
    db.execute(
        "UPDATE requests SET status=?,fulfilled_units=? WHERE id=?",
        (data.status, fulfilled, request_id),
    )
    current = {**row, "status": data.status, "fulfilled_units": fulfilled}
    audit(db, user, "request", request_id, data.status, row, current)
    notify(
        db,
        recipients(db, facility=row["requester_id"])
        + recipients(db, facility=row["supplier_id"]),
        "request_" + data.status,
        request_id,
    )
    return current


@router.post("/ambulances", status_code=201)
def register_unit(data: Unit, db: DB, user: User):
    allow(user, "admin")
    key = db.execute(
        """INSERT INTO ambulances(name,unit_type,latitude,longitude,base_latitude,base_longitude,updated_at)
        VALUES(:name,:unit_type,:latitude,:longitude,:latitude,:longitude,:stamp)""",
        {**data.model_dump(), "stamp": now()},
    ).lastrowid
    audit(db, user, "ambulance", key, "registered", after=data.model_dump())
    return record(db, "SELECT * FROM ambulances WHERE id=?", (key,))


def visible_units(db, user):
    return db.execute(
        """SELECT a.* FROM ambulances a WHERE ? OR a.id=? OR a.id IN (
        SELECT ambulance_id FROM incidents WHERE hospital_id=? AND status NOT IN
        ('reported','triaged','cancelled','resolved','resolved_on_scene','unreachable')) ORDER BY a.id""",
        (
            user["role"] in ("admin", "dispatcher"),
            user["ambulance_id"],
            user["facility_id"],
        ),
    ).fetchall()


@router.get("/ambulances", response_model=list[responses.Vehicle])
def units(db: DB, user: User):
    allow(user, "driver", "admin", "dispatcher", "hospital", "viewer")
    return visible_units(db, user)


def own_unit(db, user, unit_id):
    allow(user, "admin", "driver")
    if user["role"] == "driver" and user["ambulance_id"] != unit_id:
        raise HTTPException(403, "Outside your crew")
    return record(db, "SELECT * FROM ambulances WHERE id=?", (unit_id,))


@router.put("/ambulances/{unit_id}/location")
def update_location(unit_id: int, data: DriverFix, db: DB, user: User):
    before = own_unit(db, user, unit_id)
    if before["status"] in ("idle", "out_of_service", "returning"):
        raise HTTPException(409, "Live location requires an active assignment")
    received = datetime.now(UTC)
    observed = data.observed_at.astimezone(UTC) if data.observed_at else received
    if observed > received:
        raise HTTPException(422, "Location time is in the future")
    if data.observed_at and observed < datetime.fromisoformat(before["tracking_since"]):
        raise HTTPException(409, "Location precedes this assignment")
    if before["last_fix"]:
        last = datetime.fromisoformat(before["last_fix"])
        if observed < last or (
            observed == last
            and (before["latitude"], before["longitude"])
            != (data.latitude, data.longitude)
        ):
            raise HTTPException(409, "A newer location already exists")
    db.execute(
        "UPDATE ambulances SET latitude=?,longitude=?,last_fix=?,updated_at=? WHERE id=?",
        (
            data.latitude,
            data.longitude,
            observed.isoformat(),
            received.isoformat(),
            unit_id,
        ),
    )
    audit(db, user, "ambulance", unit_id, "location")
    return {"id": unit_id, **data.model_dump()}


@router.put("/ambulances/{unit_id}/duty")
def update_duty(unit_id: int, data: Duty, db: DB, user: User):
    before = own_unit(db, user, unit_id)
    if before["status"] not in ("idle", "out_of_service"):
        raise HTTPException(409, "Unit is assigned")
    db.execute(
        "UPDATE ambulances SET status=?,updated_at=? WHERE id=?",
        (data.status, now(), unit_id),
    )
    audit(
        db,
        user,
        "ambulance",
        unit_id,
        "duty",
        {"status": before["status"]},
        data.model_dump(),
    )
    return {"id": unit_id, **data.model_dump()}


@router.get("/facilities/{facility_id}")
def profile(facility_id: int, db: DB, user: User):
    facility_access(user, facility_id)
    return record(db, "SELECT * FROM facilities WHERE id=?", (facility_id,))


@router.put("/facilities/{facility_id}")
def update_profile(facility_id: int, data: Facility, db: DB, user: User):
    facility_access(user, facility_id, write=True)
    if user["role"] != "admin" and not user["manage_staff"]:
        raise HTTPException(403, "Organization administrator required")
    before = record(db, "SELECT * FROM facilities WHERE id=?", (facility_id,))
    if data.kind != before["kind"]:
        raise HTTPException(409, "Facility type is fixed at registration")
    db.execute(
        "UPDATE facilities SET name=:name,latitude=:latitude,longitude=:longitude,address=:address,contact=:contact WHERE id=:id",
        {**data.model_dump(), "id": facility_id},
    )
    result = {"id": facility_id, **data.model_dump()}
    audit(db, user, "facility", facility_id, "updated", before, result)
    return result


@router.get("/facilities/{facility_id}/history")
def facility_history(facility_id: int, db: DB, user: User):
    facility_access(user, facility_id)
    record(db, "SELECT id FROM facilities WHERE id=?", (facility_id,))
    return history(
        db.execute(
            """SELECT * FROM audit WHERE (entity='facility' AND entity_id=?) OR
            (entity='inventory' AND json_extract(after_state,'$.facility_id')=?) ORDER BY id DESC""",
            (facility_id, facility_id),
        ).fetchall()
    )


@router.get("/public/summary", response_model=responses.Summary)
def public_summary(db: DB):
    return db.execute(
        "SELECT count(*) AS on_duty FROM ambulances WHERE status!='out_of_service'"
    ).fetchone()
