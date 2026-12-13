"""Exercise one synthetic incident from report to handover on a running demo API."""

import argparse
from getpass import getpass

import httpx2 as httpx


def run(client, password):
    def login(name):
        result = client.post(
            "/auth/login", json={"email": name + "@demo.invalid", "password": password}
        )
        result.raise_for_status()
        return {"Authorization": "Bearer " + result.json()["access_token"]}

    def send(method, path, **kwargs):
        response = client.request(method, path, **kwargs)
        response.raise_for_status()
        return response.json()

    desk, driver = login("dispatch"), login("driver")
    point = {"latitude": 22.57, "longitude": 88.36}
    report = send(
        "POST",
        "/incidents",
        json={
            **point,
            "kind": "trauma",
            "priority": "urgent",
            "bed": "icu",
            "unit_type": "advanced",
        },
    )
    url = f"/incidents/{report['id']}"
    send("PATCH", url + "/triage", headers=desk, json={"priority": "urgent"})
    choices = send("GET", url + "/matches", headers=desk)
    if not choices["hospitals"] or not any(u["id"] == 1 for u in choices["ambulances"]):
        send("PATCH", url + "/status", headers=desk, json={"status": "cancelled"})
        raise RuntimeError("The demo needs an available ICU and DEMO-01 on duty")
    send(
        "POST",
        url + "/assign",
        headers=desk,
        json={
            "ambulance_id": 1,
            "hospital_id": choices["hospitals"][0]["id"],
            "reason": "Demo crew",
        },
    )
    send(
        "PUT",
        "/ambulances/1/location",
        headers=driver,
        json={"latitude": 22.572, "longitude": 88.362},
    )
    for stage in ("en_route", "on_scene", "transporting", "at_hospital", "handover"):
        send("PATCH", url + "/status", headers=driver, json={"status": stage})
    send("PATCH", url + "/status", headers=desk, json={"status": "resolved"})
    return send(
        "GET", url + "/status", headers={"X-Report-Token": report["tracking_token"]}
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    args = parser.parse_args()
    with httpx.Client(base_url=args.url, timeout=10) as client:
        print(run(client, getpass("Demo password: ")))
