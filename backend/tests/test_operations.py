from datetime import date, timedelta
from unittest.mock import Mock

import pytest
from starlette.websockets import WebSocketDisconnect

from sehrms.db import transaction


@pytest.mark.basic
def test_register_facility_vehicle_and_scoped_account(api, auth):
    admin = auth("admin")
    data = {
        "kind": "hospital",
        "name": "Demo New Clinic",
        "latitude": -90,
        "longitude": 180,
    }
    facility = api.post("/facilities", headers=admin, json=data)
    assert facility.status_code == 201
    assert api.post("/facilities", headers=admin, json=data).status_code == 409
    vehicle = api.post(
        "/ambulances",
        headers=admin,
        json={"name": "Demo-99", "unit_type": "basic", "latitude": 0, "longitude": 0},
    )
    assert vehicle.status_code == 201
    credentials = {"email": "new@demo.invalid", "password": "a-test-password"}
    new = api.post(
        "/users",
        headers=admin,
        json={**credentials, "role": "hospital", "facility_id": facility.json()["id"]},
    )
    assert new.status_code == 201 and "password" not in new.json()
    assert api.post("/auth/login", json=credentials).status_code == 200
    assert (
        api.patch(
            f"/users/{new.json()['id']}", headers=admin, json={"active": False}
        ).status_code
        == 200
    )
    assert api.post("/auth/login", json=credentials).status_code == 401
    assert (
        api.put(
            "/ambulances/2/duty",
            headers=auth("driver2"),
            json={"status": "out_of_service"},
        ).status_code
        == 200
    )


@pytest.mark.edge
def test_cross_crew_readonly_and_privileged_account_creation(api, auth):
    point = {"latitude": 0, "longitude": 0}
    assert (
        api.put(
            "/ambulances/2/location", headers=auth("driver"), json=point
        ).status_code
        == 403
    )
    assert (
        api.put(
            "/facilities/1/inventory",
            headers=auth("viewer"),
            json={"item": "icu", "total": 3},
        ).status_code
        == 403
    )
    assert (
        api.post(
            "/users",
            headers=auth("hospital"),
            json={
                "role": "admin",
                "email": "new@demo.invalid",
                "password": "a-test-password",
            },
        ).status_code
        == 403
    )
    assert api.get("/analytics", headers=auth("user")).status_code == 403
    with (
        pytest.raises(WebSocketDisconnect),
        api.websocket_connect(
            "/live", headers={"Authorization": "Bearer invalid"}
        ) as ws,
    ):
        ws.receive_json()


@pytest.mark.basic
def test_reporter_location_correction_and_scoped_tracking(api, auth):
    report = api.post(
        "/incidents",
        json={"kind": "other", "priority": "minor", "latitude": 0, "longitude": 0},
    ).json()
    url = f"/incidents/{report['id']}/location"
    point = {"latitude": -45.0, "longitude": 179.0}
    assert (
        api.put(url, json=point, headers={"X-Report-Token": "incorrect"}).status_code
        == 404
    )
    changed = api.put(
        url, json=point, headers={"X-Report-Token": report["tracking_token"]}
    )
    assert changed.status_code == 200
    assert (
        api.get(f"/incidents/{report['id']}", headers=auth("dispatch")).json()[
            "longitude"
        ]
        == 179
    )
    assert (
        api.put(
            url,
            json={**point, "latitude": 91},
            headers={"X-Report-Token": report["tracking_token"]},
        ).status_code
        == 422
    )


@pytest.mark.basic
def test_bank_transfer_reserves_earliest_expiry_and_preserves_lot(api, auth):
    bank, east = auth("bank"), auth("east")
    exp = str(date.today() + timedelta(days=2))
    assert (
        api.put(
            "/facilities/3/inventory",
            headers=bank,
            json={"item": "O-", "total": 1, "expires": exp},
        ).status_code
        == 200
    )
    url = "/requests/" + str(
        api.post(
            "/requests", headers=east, json={"supplier_id": 3, "item": "O-", "units": 2}
        ).json()["id"]
    )
    assert api.patch(url, headers=bank, json={"status": "approved"}).status_code == 200
    assert api.patch(url, headers=bank, json={"status": "fulfilled"}).status_code == 200
    lots = api.get("/facilities/4/inventory", headers=east).json()
    assert any(row["expires"] == exp and row["available"] == 1 for row in lots)


@pytest.mark.edge
def test_concurrent_last_bed_and_invalid_capacity(api, auth):
    from concurrent.futures import ThreadPoolExecutor

    staff, other = auth("hospital"), auth("riverside")
    stock = next(
        r
        for r in api.get("/facilities/1/inventory", headers=staff).json()
        if r["item"] == "icu"
    )
    body = {"item": "icu", "total": 1, "occupied": 0, "version": stock["version"]}
    assert (
        api.put("/facilities/1/inventory", headers=staff, json=body).status_code == 200
    )
    urls = [
        "/requests/"
        + str(
            api.post(
                "/requests",
                headers=other,
                json={"supplier_id": 1, "item": "icu", "units": 1},
            ).json()["id"]
        )
        for _ in range(2)
    ]

    def approve(url):
        return api.patch(url, headers=staff, json={"status": "approved"}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(approve, urls)) == [200, 409]
    current = next(
        r
        for r in api.get("/facilities/1/inventory", headers=staff).json()
        if r["item"] == "icu"
    )
    assert current["available"] == 0
    assert (
        api.put(
            "/facilities/1/inventory",
            headers=staff,
            json={**body, "total": 0, "version": current["version"]},
        ).status_code
        == 409
    )


@pytest.mark.edge
def test_rate_limit_and_invalid_payload(api):
    body = {"latitude": 0, "longitude": 0, "kind": "other", "priority": "minor"}
    assert (
        api.post("/incidents", json={**body, "patient_name": "unexpected"}).status_code
        == 422
    )
    for _ in range(30):
        assert api.post("/incidents", json=body).status_code == 201
    assert api.post("/incidents", json=body).status_code == 429


@pytest.mark.basic
def test_email_queue_delivery_and_retry(api, database, monkeypatch):
    from sehrms.mail import deliver_one

    monkeypatch.setenv("SEHRMS_SMTP_HOST", "test.invalid")
    sender = Mock(side_effect=[OSError("temporarily unavailable"), None])
    assert (
        api.post(
            "/incidents",
            json={"latitude": 1, "longitude": 2, "kind": "other", "priority": "urgent"},
        ).status_code
        == 201
    )
    assert deliver_one(database, sender=sender)
    with transaction(database, write=True) as db:
        row = db.execute("SELECT * FROM email_queue").fetchone()
        assert row["state"] == "pending" and row["attempts"] == 1
        db.execute("UPDATE email_queue SET next_attempt=0")
    assert deliver_one(database, sender=sender)
    with transaction(database) as db:
        assert db.execute("SELECT state FROM email_queue").fetchone()["state"] == "sent"
    assert not deliver_one(database, sender=sender)


@pytest.mark.basic
def test_partial_blood_fulfilment_tracks_cumulative_units(api, auth):
    hospital, bank = auth("hospital"), auth("bank")
    order = api.post(
        "/requests",
        headers=hospital,
        json={"supplier_id": 3, "item": "O-", "units": 4, "urgency": "emergency"},
    )
    order.raise_for_status()
    url = f"/requests/{order.json()['id']}"
    api.patch(url, headers=bank, json={"status": "approved"}).raise_for_status()
    body = {"status": "partially_fulfilled", "fulfilled_units": 2}
    result = api.patch(url, headers=bank, json=body)
    assert result.json()["fulfilled_units"] == 2
    assert api.patch(url, headers=bank, json=body).status_code == 409
    cancelled = api.patch(url, headers=hospital, json={"status": "cancelled"})
    assert cancelled.json()["fulfilled_units"] == 2
    row = next(
        r
        for r in api.get("/facilities/3/inventory", headers=bank).json()
        if r["item"] == "O-"
    )
    assert row["total"] == row["available"] == 6


@pytest.mark.edge
def test_nonfinite_coordinates_and_bad_json(api):
    headers = {"Content-Type": "application/json"}
    assert (
        api.post(
            "/incidents",
            headers=headers,
            content=b'{"latitude":NaN,"longitude":0,"kind":"other","priority":"minor"}',
        ).status_code
        == 422
    )
    assert api.post("/incidents", headers=headers, content=b"{").status_code == 422
