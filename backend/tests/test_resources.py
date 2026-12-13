from datetime import date, timedelta

import pytest

from sehrms.demo import seed_demo

POINT = {"latitude": 22.57, "longitude": 88.36}


@pytest.mark.basic
def test_health_demo_and_public_finders(api, database):
    assert api.get("/health").json() == {"status": "ok"}
    search = {**POINT, "bed": "icu"}
    records = api.get("/public/hospitals", params=search).json()
    assert len(records) >= 2
    assert records == sorted(records, key=lambda row: row["distance_km"])
    assert set(records[0]) == {
        "id",
        "name",
        "latitude",
        "longitude",
        "availability",
        "distance_km",
        "updated_at",
    }
    seed_demo(database, "other-password")
    assert api.get("/public/hospitals", params=search).json() == records
    assert api.get("/public/blood-banks", params={**POINT, "group": "O-"}).json()


@pytest.mark.edge
@pytest.mark.parametrize(
    "params",
    [
        {"latitude": 91, "longitude": 0},
        {"latitude": 0, "longitude": -181},
        {"latitude": "nan", "longitude": 0},
        {"longitude": 0},
        {**POINT, "bed": "unknown"},
    ],
)
def test_finder_rejects_invalid_coordinates_and_categories(api, params):
    assert api.get("/public/hospitals", params=params).status_code == 422


@pytest.mark.edge
def test_boundary_and_empty_search(api):
    assert (
        api.get(
            "/public/hospitals",
            params={"latitude": -90, "longitude": 180, "radius_km": 1},
        ).json()
        == []
    )
    assert (
        api.get("/public/blood-banks", params={**POINT, "group": "X"}).status_code
        == 422
    )


@pytest.mark.basic
def test_inventory_optimistic_update_and_history(api, auth):
    staff = auth("hospital")
    url = "/facilities/1/inventory"
    original = next(
        row for row in api.get(url, headers=staff).json() if row["item"] == "icu"
    )
    data = {"item": "icu", "total": 15, "occupied": 4, "version": original["version"]}
    updated = api.put(url, headers=staff, json=data)
    assert updated.status_code == 200, updated.text
    assert updated.json()["available"] == 11
    assert api.put(url, headers=staff, json=data).status_code == 409
    audit = api.get(
        "/audit", params={"entity": "inventory"}, headers=auth("admin")
    ).json()[0]
    assert audit["before"]["total"] == original["total"]
    assert audit["after"]["total"] == 15


@pytest.mark.edge
def test_org_isolation_and_revoked_session(api, auth):
    token = auth("hospital")
    assert api.get("/facilities/2/inventory", headers=token).status_code == 403
    assert api.get("/audit", headers=token).status_code == 403
    assert api.get("/ambulances").status_code == 401
    assert api.post("/auth/logout", headers=token).status_code == 204
    assert api.get("/auth/me", headers=token).status_code == 401
    assert (
        api.post(
            "/auth/login",
            json={"email": "hospital@demo.invalid", "password": "incorrect"},
        ).status_code
        == 401
    )


@pytest.mark.basic
@pytest.mark.parametrize(
    ("source", "target", "requester", "owner", "item"),
    [
        (1, 2, "hospital", "riverside", "ventilator"),
        (3, 1, "bank", "hospital", "O-"),
    ],
)
def test_resource_request_reserves_and_fulfils(
    api, auth, source, target, requester, owner, item
):
    sender, receiver = auth(owner), auth(requester)
    request = api.post(
        "/requests",
        headers=sender,
        json={"supplier_id": source, "item": item, "units": 1},
    )
    assert request.status_code == 201, request.text
    url = f"/requests/{request.json()['id']}"
    assert (
        api.patch(url, headers=sender, json={"status": "approved"}).status_code == 403
    )
    assert (
        api.patch(url, headers=receiver, json={"status": "approved"}).status_code == 200
    )
    assert (
        api.patch(url, headers=receiver, json={"status": "fulfilled"}).status_code
        == 200
    )
    assert (
        api.patch(url, headers=receiver, json={"status": "fulfilled"}).status_code
        == 409
    )
    assert any(
        row["status"] == "fulfilled"
        for row in api.get("/requests", headers=sender).json()
    )


@pytest.mark.edge
def test_expired_lot_never_matches_and_negative_capacity_rejected(api, auth):
    bank = auth("bank")
    url = "/facilities/3/inventory"
    expired = str(date.today() - timedelta(days=1))
    assert (
        api.put(
            url, headers=bank, json={"item": "AB-", "total": 9, "expires": expired}
        ).status_code
        == 200
    )
    assert api.get("/public/blood-banks", params={**POINT, "group": "AB-"}).json() == []
    assert (
        api.put(
            url, headers=bank, json={"item": "AB-", "total": -1, "expires": expired}
        ).status_code
        == 422
    )
