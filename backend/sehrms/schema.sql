CREATE TABLE IF NOT EXISTS facilities (
 id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('hospital','bank')),
 name TEXT NOT NULL UNIQUE, latitude REAL NOT NULL, longitude REAL NOT NULL,
 address TEXT NOT NULL DEFAULT '', contact TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS ambulances (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, unit_type TEXT NOT NULL,
 latitude REAL NOT NULL, longitude REAL NOT NULL, base_latitude REAL NOT NULL, base_longitude REAL NOT NULL,
 status TEXT NOT NULL DEFAULT 'idle', tracking_since TEXT, last_fix TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL COLLATE NOCASE, password_hash TEXT NOT NULL,
 role TEXT NOT NULL, facility_id INTEGER REFERENCES facilities, ambulance_id INTEGER REFERENCES ambulances,
 active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (
 digest TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, expires REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS inventory (
 id INTEGER PRIMARY KEY, facility_id INTEGER NOT NULL REFERENCES facilities,
 item TEXT NOT NULL, component TEXT NOT NULL DEFAULT '', expires TEXT NOT NULL DEFAULT '',
 total INTEGER NOT NULL CHECK(total>=0), occupied INTEGER NOT NULL CHECK(occupied BETWEEN 0 AND total),
 version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL,
 UNIQUE(facility_id,item,component,expires)
);
CREATE TABLE IF NOT EXISTS incidents (
 id INTEGER PRIMARY KEY, tracking_hash TEXT UNIQUE NOT NULL, source TEXT NOT NULL,
 reporter_id INTEGER REFERENCES users, kind TEXT NOT NULL, priority TEXT NOT NULL, description TEXT NOT NULL,
 latitude REAL NOT NULL, longitude REAL NOT NULL, bed TEXT, equipment TEXT, unit_type TEXT,
 needs_ambulance INTEGER NOT NULL, blood_group TEXT, component TEXT NOT NULL, units INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'reported', ambulance_id INTEGER REFERENCES ambulances,
 hospital_id INTEGER REFERENCES facilities, bank_id INTEGER REFERENCES facilities,
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
 id INTEGER PRIMARY KEY, requester_id INTEGER NOT NULL REFERENCES facilities,
 supplier_id INTEGER NOT NULL REFERENCES facilities, item TEXT NOT NULL, component TEXT NOT NULL,
 urgency TEXT NOT NULL DEFAULT 'routine', reason TEXT NOT NULL DEFAULT '', fulfilled_units INTEGER NOT NULL DEFAULT 0,
 units INTEGER NOT NULL CHECK(units>0 AND fulfilled_units BETWEEN 0 AND units), status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS holds (
 inventory_id INTEGER NOT NULL REFERENCES inventory, units INTEGER NOT NULL CHECK(units>0),
 incident_id INTEGER REFERENCES incidents, request_id INTEGER REFERENCES requests,
 CHECK((incident_id IS NULL) != (request_id IS NULL))
);
CREATE INDEX IF NOT EXISTS holds_inventory ON holds(inventory_id);
CREATE TABLE IF NOT EXISTS audit (
 id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, action TEXT NOT NULL,
 actor INTEGER REFERENCES users, before_state TEXT, after_state TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_entity ON audit(entity,entity_id,id);
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, event TEXT NOT NULL,
 entity_id INTEGER NOT NULL, priority TEXT NOT NULL, created_at TEXT NOT NULL, acknowledged_at TEXT
);
CREATE TABLE IF NOT EXISTS email_queue (
 id INTEGER PRIMARY KEY REFERENCES notifications, attempts INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'pending', next_attempt REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS demo_seed (version INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS organization_admins (
 user_id INTEGER PRIMARY KEY REFERENCES users
);
CREATE TABLE IF NOT EXISTS preferences (
 user_id INTEGER PRIMARY KEY REFERENCES users, email_enabled INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS additional_roles (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, role TEXT NOT NULL,
 facility_id INTEGER REFERENCES facilities, ambulance_id INTEGER REFERENCES ambulances, manage_staff INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS unique_scope ON additional_roles(user_id,role,ifnull(facility_id,0),ifnull(ambulance_id,0));
CREATE TABLE IF NOT EXISTS session_roles (
 token_digest TEXT PRIMARY KEY REFERENCES sessions(digest) ON DELETE CASCADE,
 role_id INTEGER NOT NULL REFERENCES additional_roles(id)
);
