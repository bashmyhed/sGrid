import os
import socket
import subprocess
import sys
import time
from io import BytesIO
from pathlib import Path

import httpx2 as httpx
import pytest


@pytest.mark.basic
def test_documented_demo_over_http_and_live_transports(database):
    from websockets.sync.client import connect

    from demo_scenario import run

    # Pass a bound socket to Uvicorn so parallel tests cannot claim the same port.
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        root = Path(__file__).resolve().parents[1]
        proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "sehrms.app:create_app",
                "--factory",
                "--fd",
                str(listener.fileno()),
                "--no-access-log",
            ],
            cwd=root,
            env={**os.environ, "SEHRMS_DB": str(database)},
            pass_fds=(listener.fileno(),),
        )
        try:
            with httpx.Client(
                base_url=f"http://127.0.0.1:{port}", timeout=4, trust_env=False
            ) as client:
                for _ in range(100):
                    try:
                        if client.get("/health").status_code == 200:
                            break
                    except httpx.TransportError:
                        time.sleep(0.05)
                    assert proc.poll() is None
                else:
                    pytest.fail("Server failed to become ready")
                assert (
                    "/incidents/{key}/assign"
                    in client.get("/openapi.json").json()["paths"]
                )
                with client.stream("GET", "/events") as stream:
                    assert next(stream.iter_lines()) == 'data: {"type":"ready"}'
                with connect(f"ws://127.0.0.1:{port}/live", proxy=None) as ws:
                    assert '"ready"' in ws.recv(timeout=4)
                assert run(client, "test-password")["status"] == "resolved"
        finally:
            proc.terminate()
            proc.wait(timeout=10)


@pytest.mark.basic
def test_organization_profile_history_and_staff_scope(api, auth):
    manager = auth("hospital")
    data = api.get("/facilities/1", headers=manager).json()
    del data["id"]
    assert (
        api.put(
            "/facilities/1", headers=manager, json={**data, "contact": "Demo duty desk"}
        ).status_code
        == 200
    )
    assert (
        api.get("/facilities/1/history", headers=manager).json()[0]["action"]
        == "updated"
    )
    account = {
        "email": "new-viewer@demo.invalid",
        "password": "test-password",
        "role": "viewer",
        "facility_id": 1,
    }
    created = api.post("/users", headers=manager, json=account)
    assert created.status_code == 201
    change = f"/users/{created.json()['id']}/membership"
    assert (
        api.put(
            change, headers=manager, json={"role": "hospital", "facility_id": 1}
        ).status_code
        == 200
    )
    assert (
        api.put(
            change, headers=manager, json={"role": "viewer", "facility_id": 2}
        ).status_code
        == 403
    )
    assert (
        api.patch(
            f"/users/{created.json()['id']}",
            headers=auth("riverside"),
            json={"active": False},
        ).status_code
        == 403
    )


@pytest.mark.basic
def test_optional_address_lookup(api, monkeypatch):
    from sehrms import geocoding

    monkeypatch.delenv("SEHRMS_GEOCODER_URL", raising=False)
    assert (
        api.post("/public/geocode", json={"address": "Demo square"}).status_code == 503
    )
    monkeypatch.setenv("SEHRMS_GEOCODER_URL", "https://geo.invalid")
    monkeypatch.setattr(
        geocoding,
        "urlopen",
        lambda request, timeout: BytesIO(b'[{"lat":"22.57","lon":"88.36"}]'),
    )
    assert api.post("/public/geocode", json={"address": "Demo square"}).json() == [
        {"latitude": 22.57, "longitude": 88.36}
    ]


@pytest.mark.edge
def test_silent_email_preference_and_foreign_ack(api, auth, monkeypatch):
    desk = auth("dispatch")
    monkeypatch.setenv("SEHRMS_SMTP_HOST", "example.invalid")
    assert (
        api.put(
            "/notifications/preferences", headers=desk, json={"email_enabled": False}
        ).status_code
        == 200
    )
    assert (
        api.post(
            "/incidents",
            json={
                "kind": "trauma",
                "priority": "urgent",
                "latitude": 0,
                "longitude": 0,
            },
        ).status_code
        == 201
    )
    delivered = api.get("/notifications/delivery", headers=desk).json()[0]
    assert delivered["email_state"] is None
    assert (
        api.post(
            f"/notifications/{delivered['id']}/ack", headers=auth("hospital")
        ).status_code
        == 404
    )


@pytest.mark.edge
def test_matching_equipment_type_and_insufficient_blood_rolls_back(api, auth):
    desk = auth("dispatch")
    report = api.post(
        "/incidents",
        json={
            "kind": "trauma",
            "priority": "urgent",
            "unit_type": "advanced",
            "bed": "icu",
            "blood_group": "O-",
            "units": 9,
            "equipment": "ventilator",
            "latitude": 22.57,
            "longitude": 88.36,
        },
    ).json()
    url = f"/incidents/{report['id']}"
    api.patch(
        url + "/triage", headers=desk, json={"priority": "immediate"}
    ).raise_for_status()
    matches = api.get(url + "/matches", headers=desk).json()
    assert [u["id"] for u in matches["ambulances"]] == [1]
    assert matches["blood_banks"] == []
    inventory = api.get("/facilities/1/inventory", headers=desk).json()
    result = api.post(
        url + "/assign",
        headers=desk,
        json={"hospital_id": 1, "ambulance_id": 1, "bank_id": 3},
    )
    assert result.status_code == 409
    assert api.get("/facilities/1/inventory", headers=desk).json() == inventory
    assert api.get("/ambulances", headers=desk).json()[0]["status"] == "idle"


@pytest.mark.basic
def test_reassignment_scope_and_override_reason(api, auth):
    desk = auth("dispatch")
    key = api.post(
        "/incidents",
        json={
            "kind": "trauma",
            "priority": "urgent",
            "latitude": 22.57,
            "longitude": 88.36,
            "bed": "icu",
        },
    ).json()["id"]
    url = f"/incidents/{key}"
    api.patch(
        url + "/triage", headers=desk, json={"priority": "urgent"}
    ).raise_for_status()
    first = {"hospital_id": 1, "ambulance_id": 1}
    assert api.post(url + "/assign", headers=desk, json=first).status_code == 200
    second = {"hospital_id": 2, "ambulance_id": 2}
    assert api.put(url + "/assignment", headers=desk, json=second).status_code == 422
    assert api.get(url, headers=desk).json()["ambulance_id"] == 1
    assert (
        api.put(
            url + "/assignment", headers=desk, json={**second, "reason": "Crew change"}
        ).status_code
        == 200
    )
    assert api.get(url, headers=auth("driver")).status_code == 404
    assert api.get(url, headers=auth("driver2")).status_code == 200


@pytest.mark.edge
def test_secondary_shift_role_is_scoped_and_revocable(api, auth):
    admin, driver, other = auth("admin"), auth("driver"), auth("driver2")
    user_id = api.get("/auth/me", headers=driver).json()["id"]
    url = f"/users/{user_id}/roles"
    grant = api.post(url, headers=admin, json={"role": "viewer", "facility_id": 2})
    grant.raise_for_status()
    key = grant.json()["id"]
    assert api.put(f"/auth/roles/{key}", headers=other).status_code == 404
    assert api.put(f"/auth/roles/{key}", headers=driver).status_code == 200
    assert api.get("/facilities/1/inventory", headers=driver).status_code == 403
    assert api.get("/facilities/2/inventory", headers=driver).status_code == 200
    assert api.delete(f"{url}/{key}", headers=admin).status_code == 204
    assert api.get("/auth/me", headers=driver).status_code == 401


@pytest.mark.basic
def test_public_summary_counts_on_duty_only(api, auth):
    assert api.get("/public/summary").json() == {"on_duty": 2}
    result = api.put(
        "/ambulances/1/duty", headers=auth("driver"), json={"status": "out_of_service"}
    )
    result.raise_for_status()
    assert api.get("/public/summary").json() == {"on_duty": 1}
