# SanjeevaniGrid: Backend Tasks and API Contract

Frontend lives in `app/` (React + Vite, branch `frontend`). Backend lives in `server/`.

The frontend currently runs on mock data (`app/src/services/mockData.js`). Every API below replaces one mock function in `app/src/services/api.js`. **Field names must match exactly.** If you want a different name, tell the frontend first. A rename on one side only breaks pages silently (numbers show up empty).

---

## 0. General rules

- **Base URL:** `http://localhost:<PORT>`. Tell the frontend the port.
- **Format:** JSON only (`Content-Type: application/json`).
- **Errors:** `{ "message": "human readable text" }` with the right status:
  `400` bad input, `401` not logged in / bad or expired token, `403` wrong role, `404` not found.
- **IDs:** every object has an `id`. If you use MongoDB, map `_id` to `id` in responses.
- **Time:** ISO 8601 with timezone, e.g. `2026-11-28T09:42:00+05:30`.
- **CORS:** allow origin `http://localhost:5173` (add the deployed frontend URL later), methods `GET, POST, PATCH, OPTIONS`, headers `Content-Type, Authorization`. Answer preflight `OPTIONS` requests. This is the most common integration problem.
- **Secrets:** JWT secret and DB URL go in `.env`. Add `.env` to `.gitignore`. Commit a `.env.example` instead.
- **Git:** work on a `backend` branch. We merge both branches into `main` with a Pull Request at the end.
- **Testing:** use Postman or the Thunder Client VS Code extension while building.

### Who can call what

| Endpoint | Access |
|---|---|
| `POST /api/auth/login` | Public |
| `GET /api/hospitals` | Public (Citizen View uses it) |
| `GET /api/ambulances` | Public, read-only (Landing page stat uses it) |
| `GET /api/audit` | `dispatcher` only |
| `GET /api/analytics/incidents` | `dispatcher` only |

Protected endpoints need the header `Authorization: Bearer <token>`.

---

## 1. Phase 1: build these first (the frontend is waiting on them)

Suggested order: seed data, hospitals, login, ambulances, audit, analytics.

### 1.1 Seed data

Create these on server start (or with a seed script). Copy hospitals, ambulances and audit logs from `app/src/services/mockData.js` so both sides show the same numbers.

Users (all passwords `demo123`, stored as a **bcrypt hash**):

| name | email | role | link |
|---|---|---|---|
| Dr. A. Sen | hospital@sgrid.demo | `hospital_admin` | `hospitalId: 1` |
| Ravi | ambulance@sgrid.demo | `ambulance_operator` | `ambulanceId: 4` |
| Control Room | dispatcher@sgrid.demo | `dispatcher` | none |

### 1.2 `GET /api/hospitals` (public)

```json
[
  {
    "id": 1,
    "name": "City General Hospital",
    "area": "Salt Lake",
    "lat": 22.5867,
    "lng": 88.4171,
    "totalBeds": 200,
    "availableBeds": 34,
    "icuAvailable": 5,
    "oxygen": true
  }
]
```
`lat` and `lng` are required. The Incident matching and the Citizen View distance both depend on them.

### 1.3 `POST /api/auth/login` (public)

Request:
```json
{ "email": "dispatcher@sgrid.demo", "password": "demo123" }
```
Success `200`:
```json
{
  "token": "<JWT>",
  "user": { "id": 3, "name": "Control Room", "role": "dispatcher" }
}
```
For a hospital admin, `user` also has `hospitalId`. For an ambulance operator, `user` also has `ambulanceId`.

Wrong email or password: `401` with `{ "message": "Invalid email or password" }`. Use the same message for both cases so nobody can tell which one was wrong.

Rules:
- Roles are exactly `hospital_admin`, `ambulance_operator`, `dispatcher`.
- Hash with bcrypt. Never return the password or hash.
- JWT payload: `userId`, `role`, `hospitalId` (if any), `ambulanceId` (if any). Expiry about 8 hours.
- Middleware: no token or expired token gives `401`. Valid token with the wrong role gives `403`.

### 1.4 `GET /api/ambulances` (public, read-only)

```json
[
  { "id": 1, "code": "AMB-101", "area": "Salt Lake", "lat": 22.578, "lng": 88.408, "status": "available", "type": "ALS" }
]
```
`status` is `available` or `busy`. `type` is `ALS` or `BLS`.

### 1.5 `GET /api/audit` (dispatcher only)

```json
[
  {
    "id": 1,
    "time": "2026-11-28T09:42:00+05:30",
    "actor": "Dr. A. Sen",
    "role": "Hospital Admin",
    "category": "hospital",
    "action": "Beds updated",
    "target": "City General Hospital",
    "details": "Available beds 40 → 34"
  }
]
```
`category` is `hospital`, `ambulance` or `incident`. Newest first is nice, but the frontend sorts anyway.

### 1.6 `GET /api/analytics/incidents` (dispatcher only)

```json
{
  "trend": [
    { "day": "Sun 22", "total": 12, "critical": 2 }
  ],
  "byType": [
    { "type": "Road accident", "count": 31 }
  ]
}
```
- `trend` has the last 7 days including today, oldest first. `day` is a ready-made label like `Sat 28`; the frontend shows it as it is.
- `byType` types: `Road accident`, `Cardiac emergency`, `Breathing difficulty`, `Stroke`, `Burns`, `Other`.
- For now seed some incidents (or return fixed data) so the chart is not empty. Replace it with a real group-by on the incidents collection later.

### Phase 1 is done when

- [ ] All 3 demo users can log in, and a wrong password gives `401`
- [ ] `GET /api/hospitals` and `GET /api/ambulances` work without a token
- [ ] `GET /api/audit` gives `401` without a token and `403` with the hospital admin token
- [ ] A browser page on `localhost:5173` can call the API without a CORS error
- [ ] Port number and server start command are written in `server/README` or `docs/Index.md`

---

## 2. Phase 2: provisional, will be finalized after frontend "Round B"

The frontend is about to add a Hospital Admin dashboard, an Ambulance Operator dashboard and a citizen "Report incident" form. **Do not start these before Phase 1 is done.** The incident endpoints below will be confirmed with exact fields once the frontend pages exist.

| Endpoint | Access | Purpose |
|---|---|---|
| `PATCH /api/hospitals/:id` | `hospital_admin`, own hospital only | Update `availableBeds`, `icuAvailable`, `oxygen` |
| `PATCH /api/ambulances/:id/status` | `ambulance_operator`, own ambulance only | Body `{ "status": "available" \| "busy" }` |
| `POST /api/incidents` | Public (citizens, no login) | Create an incident |
| `GET /api/incidents` | `dispatcher` | List incidents with status |
| `GET /api/incidents/:id/match` | `dispatcher` | Best hospital and ambulance (rules below) |
| `POST /api/incidents/:id/dispatch` | `dispatcher` | Confirm dispatch: ambulance becomes `busy`, incident becomes `dispatched` |

Security rules (these matter for the Review Committee):
- **The hospital or ambulance id comes from the token, never from the request body.** A hospital admin must not be able to edit another hospital by changing the id.
- Validate input: `availableBeds` is an integer from `0` to `totalBeds`, `icuAvailable` is an integer `>= 0`, `status` is one of the allowed values. Otherwise `400`.
- **Every write creates an audit entry on the backend**, using the actor name and role from the token and a readable `details` text such as `Available beds 40 → 34`. The frontend never sends audit entries; otherwise anybody could fake them.

### Matching rules

The frontend already runs this logic as a demo in `app/src/services/matching.js`. The backend should own it in the end (the logic follows the synopsis).

- **Distance:** Haversine formula, in km, straight line.
- **Hospital:** keep only those with `availableBeds > 0`. If the incident needs ICU, also `icuAvailable > 0`. If it needs oxygen, also `oxygen == true`. Pick the nearest to the incident.
- **Ambulance:** keep only `status == "available"`. If `severity` is `critical` and at least one free `ALS` ambulance exists, keep only `ALS`. Pick the nearest.
- **Response shape:** `{ hospital, ambulance, otherHospitals, otherAmbulances }`. Each hospital or ambulance object also carries `distanceKm` (number). `hospital` or `ambulance` is `null` if nothing matches. `otherHospitals` and `otherAmbulances` are the next 2 nearest. ETA is calculated by the frontend.
- Incident fields: `type`, `severity` (`moderate` | `high` | `critical`), `area`, `lat`, `lng`, `needsIcu`, `needsOxygen`. Reporter name and phone may be added.

---

## 3. Phase 3: real-time updates

After any write (hospital update, ambulance status, incident created or dispatched) the server should push an event so open pages update without refresh.

Proposed events: `hospital:updated`, `ambulance:updated`, `incident:created`, `incident:dispatched`, `audit:new` (dispatchers only). The payload is the updated object.

Technology: Socket.io if the backend is Node, plain WebSocket if it is Go. Please tell the frontend which one so the right client library is used.

---

## 4. Phase 4: deploy

- Backend on Render, MongoDB on Atlas (allow the server's IP).
- Add the deployed frontend URL to the CORS allowed origins.
- The frontend (Vercel) reads the backend URL from `VITE_API_URL`.
- README: how to install, set `.env`, seed and start the server.

---
