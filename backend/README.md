# SEHRMS backend

Run the API from this directory with Python 3.12 or newer. The demo uses a local SQLite database. The seed command prompts for a password and adds fictional hospitals, blood banks, staff, and ambulance base coordinates. Running it again preserves existing edits.

```sh
python -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m sehrms.demo
.venv/bin/python -m uvicorn sehrms.app:create_app --factory --no-access-log
```

Open [Swagger UI](http://127.0.0.1:8000/docs) for the HTTP contract. Use `SEHRMS_DB` to select a database file. The default is `backend/data/sehrms.sqlite3`. The API creates the schema on startup. Demo data requires the separate seed command.

## Tests

```sh
.venv/bin/python -m pytest -v
.venv/bin/python -m pytest -m basic
.venv/bin/python -m pytest -m edge
```

Each test exercises a temporary database. The basic label covers expected workflows. The edge label covers validation, access boundaries, failed transitions and competing assignments.

## Run the dispatch demo

The seed creates eight fictional hospitals around Kolkata, two blood banks with dated stock lots, and two ambulance crews. Units start at their synthetic base coordinates. To watch an ambulance move, open a dispatcher session, assign an incident, then submit a location as the assigned driver. The scripted example performs the entire sequence against the running server.

```sh
.venv/bin/python demo_scenario.py
```

Enter the password chosen during seeding. A successful run prints an incident ID and `resolved`. Each run uses one ICU bed until hospital staff release it by updating occupancy. The scenario needs the development requirements.

Sign in through `POST /auth/login` using the seed password and one of these email addresses.

- `dispatch@demo.invalid` coordinates incidents. `admin@demo.invalid` manages accounts and reads the platform audit log.
- `driver@demo.invalid` operates DEMO-01 (unit 1). `driver2@demo.invalid` operates DEMO-02 (unit 2).
- `hospital@demo.invalid` manages Garden Hospital (facility 1). `riverside@demo.invalid` maintains the inventory at Riverside Hospital (facility 2).
- `bank@demo.invalid` manages Central Blood Bank (facility 3). `east@demo.invalid` maintains East Blood Bank (facility 4).
- `viewer@demo.invalid` has read access at Garden Hospital. `user@demo.invalid` can report an incident and receive account notifications. The public finders and report form also work anonymously.

For a fresh installation with your own data, skip the seed step and run `.venv/bin/python -m sehrms.auth your-address@example.org` to create the first administrator. For unattended demo seeding, the command also accepts `SEHRMS_DEMO_PASSWORD`.

See the [API guide](docs/api.md) for location requests, matching and reservation rules, transport protocols, and optional integrations. The backend follows the core and extended workflows in the [SEHRMS design reports](https://github.com/bashmyhed/SEHRMS).

## Storage and verification

SQLite persists the inventory, incident timeline, reservations, sessions and delivery records in the same database. A write transaction covers the resource change, audit entries and notifications. A failed allocation rolls back every part. Connections use foreign keys and WAL mode. The live feed reads committed events. Run a single API worker for consistent in-memory rate limits.

The integration suite starts Uvicorn on a temporary loopback port and runs the same demo script used above. Other tests exercise the HTTP and WebSocket handlers against isolated copies of a seeded database. Use `.venv/bin/ruff check .` and `.venv/bin/ruff format --check .` to verify the Python style.

To package the API from this directory, run `docker build -t sehrms-api .`. Mount a volume at `/srv/backend/data` so the seed and server share persistent state.

```sh
docker volume create sehrms-demo
docker run --rm -it -v sehrms-demo:/srv/backend/data sehrms-api python -m sehrms.demo
docker run --rm -p 127.0.0.1:8000:8000 -v sehrms-demo:/srv/backend/data sehrms-api
```
