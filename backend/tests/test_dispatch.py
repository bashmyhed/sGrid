from concurrent.futures import ThreadPoolExecutor

import pytest

POINT = {"latitude": 22.57, "longitude": 88.36}
REPORT = {**POINT, "kind": "trauma", "priority": "urgent", "bed": "icu"}
ASSIGN = {"ambulance_id": 1, "hospital_id": 1}


def report(api):
    response = api.post("/incidents", json=REPORT)
    assert response.status_code == 201, response.text
    return response.json()


def triage(api, token):
    incident = report(api)
    url = f"/incidents/{incident['id']}"
    assert (
        api.patch(
            url + "/triage", headers=token, json={"priority": "urgent"}
        ).status_code
        == 200
    )
    return incident, url


@pytest.mark.basic
def test_report_dispatch_driver_location_and_handover(api, auth):
    desk, driver = auth("dispatch"), auth("driver")
    incident, url = triage(api, desk)
    public = {"X-Report-Token": incident["tracking_token"]}
    assert api.get(url + "/status", headers=public).json()["status"] == "triaged"
    choices = api.get(url + "/matches", headers=desk).json()
    assert choices["ambulances"][0]["id"] == 1
    assert choices["hospitals"][0]["id"] == 1
    assert api.post(url + "/assign", headers=desk, json=ASSIGN).status_code == 200
    location = {"latitude": 22.58, "longitude": 88.37}
    assert (
        api.put("/ambulances/1/location", headers=driver, json=location).status_code
        == 200
    )
    markers = api.get("/map", headers=desk).json()
    assert any(
        m["kind"] == "ambulance" and m["latitude"] == location["latitude"]
        for m in markers
    )
    for stage in ["en_route", "on_scene", "transporting", "at_hospital", "handover"]:
        assert (
            api.patch(
                url + "/status", headers=driver, json={"status": stage}
            ).status_code
            == 200
        )
    assert (
        api.patch(
            url + "/status", headers=desk, json={"status": "resolved"}
        ).status_code
        == 200
    )
    assert api.get(url + "/status", headers=public).json()["status"] == "resolved"
    assert api.get("/ambulances", headers=desk).json()[0]["status"] == "idle"
    assert "resolved" in [
        e["after"]["status"] for e in api.get(url + "/timeline", headers=desk).json()
    ]
    inbox = api.get("/notifications", headers=driver).json()
    assert inbox
    assert (
        api.post(f"/notifications/{inbox[0]['id']}/ack", headers=driver).status_code
        == 200
    )
    metrics = api.get("/analytics", headers=auth("admin")).json()
    assert metrics["incidents_by_type"] == {"trauma": 1}
    assert metrics["average_response_seconds"] >= 0


@pytest.mark.edge
def test_tracking_privacy_transitions_and_rollback(api, auth):
    desk, driver = auth("dispatch"), auth("driver")
    incident, url = triage(api, desk)
    assert (
        api.get(url + "/status", headers={"X-Report-Token": "wrong"}).status_code == 404
    )
    assert api.get(url, headers=driver).status_code == 404
    assert (
        api.put("/ambulances/1/location", headers=driver, json=POINT).status_code == 409
    )
    assert api.post(
        url + "/assign", headers=desk, json={**ASSIGN, "hospital_id": 999}
    ).status_code in (404, 409)
    assert api.get("/ambulances", headers=desk).json()[0]["status"] == "idle"
    assert (
        api.patch(
            url + "/status", headers=desk, json={"status": "resolved"}
        ).status_code
        == 409
    )
    assert all(m["kind"] in {"hospital", "bank"} for m in api.get("/map").json())
    assert api.get(
        url + "/status", headers={"X-Report-Token": incident["tracking_token"]}
    ).json() == {"id": incident["id"], "status": "triaged"}


@pytest.mark.edge
def test_concurrent_dispatch_single_winner_and_cancellation_releases(api, auth):
    desk = auth("dispatch")
    urls = [triage(api, desk)[1] for _ in range(2)]

    def assign(url):
        return api.post(url + "/assign", headers=desk, json=ASSIGN).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(assign, urls))
    assert sorted(results) == [200, 409]
    assert (
        api.patch(
            urls[results.index(200)] + "/status",
            headers=desk,
            json={"status": "cancelled"},
        ).status_code
        == 200
    )
    assert assign(urls[results.index(409)]) == 200


@pytest.mark.basic
def test_websocket_live_dispatch_event(api, auth):
    desk = auth("dispatch")
    with api.websocket_connect("/live", headers=desk) as ws:
        assert ws.receive_json()["type"] == "ready"
        incident = report(api)
        event = ws.receive_json()
        assert event["entity"] == "incident" and event["entity_id"] == incident["id"]


@pytest.mark.edge
def test_driver_rejects_late_fix_and_reporter_move_after_dispatch(api, auth):
    from datetime import UTC, datetime, timedelta

    desk, driver = auth("dispatch"), auth("driver")
    reported, url = triage(api, desk)
    api.post(url + "/assign", headers=desk, json=ASSIGN).raise_for_status()
    assert (
        api.put(
            url + "/location",
            headers={"X-Report-Token": reported["tracking_token"]},
            json=POINT,
        ).status_code
        == 409
    )
    fix = {**POINT, "observed_at": datetime.now(UTC).isoformat()}
    assert (
        api.put("/ambulances/1/location", headers=driver, json=fix).status_code == 200
    )
    old = {**POINT, "observed_at": (datetime.now(UTC) - timedelta(hours=1)).isoformat()}
    assert (
        api.put("/ambulances/1/location", headers=driver, json=old).status_code == 409
    )
    assert (
        api.put(
            "/ambulances/1/location", headers=driver, json={**POINT, "longitude": True}
        ).status_code
        == 422
    )


@pytest.mark.basic
def test_on_scene_destination_locks_new_bed_without_releasing_blood(api, auth):
    desk = auth("dispatch")
    incident = api.post(
        "/incidents", json={**REPORT, "bed": None, "blood_group": "O-", "units": 2}
    ).json()
    url = f"/incidents/{incident['id']}"
    api.patch(
        url + "/triage", headers=desk, json={"priority": "urgent"}
    ).raise_for_status()
    api.post(
        url + "/assign", headers=desk, json={"ambulance_id": 1, "bank_id": 3}
    ).raise_for_status()
    for stage in ("en_route", "on_scene"):
        api.patch(
            url + "/status", headers=desk, json={"status": stage}
        ).raise_for_status()
    body = {"hospital_id": 1, "bed": "icu", "reason": "Destination confirmed on scene"}
    changed = api.put(url + "/destination", headers=desk, json=body)
    assert changed.status_code == 200 and changed.json()["status"] == "on_scene"
    changed = api.put(
        url + "/destination", headers=desk, json={**body, "hospital_id": 2}
    )
    changed.raise_for_status()
    for facility, expected in [(1, 0), (2, 1), (3, 2)]:
        item = "O-" if facility == 3 else "icu"
        rows = api.get(f"/facilities/{facility}/inventory", headers=desk).json()
        assert sum(r["reserved"] for r in rows if r["item"] == item) == expected
    assert api.get("/ambulances", headers=desk).json()[0]["status"] == "on_scene"


@pytest.mark.edge
def test_public_live_stream_exposes_only_availability(api, auth):
    manager = auth("hospital")
    stock = next(
        r
        for r in api.get("/facilities/1/inventory", headers=manager).json()
        if r["item"] == "icu"
    )
    with api.websocket_connect("/live") as ws:
        assert ws.receive_json() == {"type": "ready"}
        report(api)
        api.put(
            "/facilities/1/inventory",
            headers=manager,
            json={
                "item": "icu",
                "total": 10,
                "occupied": 3,
                "version": stock["version"],
            },
        ).raise_for_status()
        assert ws.receive_json() == {"type": "refresh", "entity": "public_availability"}
