"""Create a repeatable synthetic dataset in a new database."""

import argparse
import os
from datetime import date, timedelta
from getpass import getpass

from .db import db_path, initialize, now, password_hash, transaction


def seed_demo(path, password):
    if len(password) < 10:
        raise ValueError("Choose a demo password of at least 10 characters")
    initialize(path)
    with transaction(path, write=True) as db:
        if db.execute("SELECT 1 FROM demo_seed").fetchone():
            return
        if any(
            db.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone()
            for table in ("facilities", "users", "ambulances", "incidents")
        ):
            raise ValueError("Choose an empty database for the demo")
        db.executemany(
            "INSERT INTO facilities(id,kind,name,latitude,longitude) VALUES(?,?,?,?,?)",
            [
                (1, "hospital", "Demo Garden Hospital", 22.571, 88.361),
                (2, "hospital", "Demo Riverside Hospital", 22.60, 88.39),
                (3, "bank", "Demo Central Blood Bank", 22.58, 88.35),
                (4, "bank", "Demo East Blood Bank", 22.61, 88.41),
                (5, "hospital", "Demo Lakeside Clinic", 22.515, 88.351),
                (6, "hospital", "Demo Harbour Medical Centre", 22.522, 88.313),
                (7, "hospital", "Demo North Teaching Hospital", 22.618, 88.377),
                (8, "hospital", "Demo Meadow Hospital", 22.550, 88.410),
                (9, "hospital", "Demo Hill Road Clinic", 22.484, 88.369),
                (10, "hospital", "Demo Park Children's Hospital", 22.582, 88.390),
            ],
        )
        for facility, scale in [
            (1, 1),
            (2, 2),
            (5, 1),
            (6, 2),
            (7, 5),
            (8, 3),
            (9, 1),
            (10, 2),
        ]:
            db.execute(
                "UPDATE facilities SET contact=? WHERE id=?",
                (f"Duty desk {facility} <duty-{facility}@demo.invalid>", facility),
            )
            for item, total, occupied in [
                ("general", 30, 22),
                ("icu", 8, 5),
                ("ccu", 4, 1),
                ("picu", 3, 1),
                ("ot", 2, 0),
                ("isolation", 5, 2),
                ("ventilator", 3, 1),
                ("oxygen", 12, 8),
                ("dialysis", 2, 1),
                ("defibrillator", 2, 0),
            ]:
                db.execute(
                    "INSERT INTO inventory(facility_id,item,total,occupied,updated_at) VALUES(?,?,?,?,?)",
                    (facility, item, total * scale, occupied * scale, now()),
                )
        for bank in (3, 4):
            for group in ("O-", "O+", "A+"):
                db.execute(
                    """INSERT INTO inventory(facility_id,item,component,expires,total,occupied,updated_at)
                    VALUES(?,?,'whole',?,8,0,?)""",
                    (bank, group, str(date.today() + timedelta(days=21)), now()),
                )
        for name, unit_type, lat, lon in [
            ("DEMO-01", "advanced", 22.571, 88.36),
            ("DEMO-02", "basic", 22.603, 88.39),
        ]:
            db.execute(
                """INSERT INTO ambulances(name,unit_type,latitude,longitude,base_latitude,base_longitude,
                updated_at) VALUES(?,?,?,?,?,?,?)""",
                (name, unit_type, lat, lon, lat, lon, now()),
            )
        for name, role, facility, unit in [
            ("admin", "admin", None, None),
            ("dispatch", "dispatcher", None, None),
            ("driver", "driver", None, 1),
            ("driver2", "driver", None, 2),
            ("hospital", "hospital", 1, None),
            ("riverside", "hospital", 2, None),
            ("bank", "bank", 3, None),
            ("east", "bank", 4, None),
            ("viewer", "viewer", 1, None),
            ("user", "citizen", None, None),
        ]:
            db.execute(
                "INSERT INTO users(email,password_hash,role,facility_id,ambulance_id) VALUES(?,?,?,?,?)",
                (name + "@demo.invalid", password_hash(password), role, facility, unit),
            )
        db.execute(
            "INSERT INTO organization_admins SELECT id FROM users WHERE email IN ('hospital@demo.invalid','bank@demo.invalid')"
        )
        db.execute("INSERT INTO demo_seed VALUES(1)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=db_path())
    args = parser.parse_args()
    seed_demo(
        args.db, os.getenv("SEHRMS_DEMO_PASSWORD") or getpass("Demo account password: ")
    )
