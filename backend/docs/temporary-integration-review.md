# sGrid frontend and backend integration review

**Archived planning review.** Connected mode is now implemented. Use the [current browser guide](../../app/README.md) and [API guide](api.md) for setup and supported behavior. The findings below describe the pre-integration revision.

**Working document · 13 December 2026 · reviewed at merge `f69f0bb`**
For the frontend and backend maintainers preparing the first connected demo. Retire this review after the accepted decisions are reflected in the API guide, frontend setup instructions, and integration tests.

## Decision summary

Keep FastAPI responsible for identity, access, matching, reservations, and incident progression. Adapt the React service layer and screens to those operations. Most integration work belongs in the frontend. Two requirements merit a small backend extension if the team keeps them: a public fleet count on the landing page and a daily critical-incident series on the analytics page. A third, saving several inventory rows atomically, depends on how the hospital editor should behave.

The frontend currently sets `USE_MOCK = true`. Its eight HTTP alternatives all returned 404 in the compatibility check against this revision. A login preflight from the Vite development origin returned 405 without an allowed-origin header. Those checks exercised the application directly. A browser login and dispatch with mock mode disabled remain integration acceptance tests.

## Architecture today

```text
Current React demo
  Browser → React Router → page components → services/api.js → in-memory fixtures
                                ↓
                    AuthProvider → localStorage
                    Incident form → client matching → local dispatch indicator

Implemented backend
  HTTP client → FastAPI router → validation + session and scope checks
                              → domain operation → SQLite transaction
                                                    ├─ operational rows and holds
                                                    ├─ audit and notifications
                                                    └─ optional email queue → SMTP worker
  WebSocket /live or SSE /events ← scoped refresh notices from committed changes
  Optional address lookup → configured Nominatim service

Recommended connection
  Browser → same-origin /api/* → reverse proxy strips /api → FastAPI
          → subscribe to refresh notices → fetch current authorized snapshot
```

**Browser.** React and Vite build the application in `app/`. React Router selects screens, Tailwind supplies styling, and Recharts renders analytics. Home, hospitals, public search, login, and the incident form are public routes. A shared route guard gates the fleet page on a login, hospital and ambulance dashboards on a role, and analytics and audit on the dispatcher role. Page components keep their own loading, result, and form state. The mock service mutates module-level arrays and adds audit entries in memory. Reloading the app can reset the fixture data while the locally stored demo session survives. Mock matching uses coordinates, availability, ICU and oxygen flags, and an advanced-unit preference for critical incidents. [Routes](../../app/src/App.jsx) · [API client](../../app/src/services/api.js) · [Matching](../../app/src/services/matching.js)

**API process.** The executable server lives in `backend/sehrms/`. Uvicorn loads the FastAPI application factory. The identity router handles accounts and sessions, the resources router owns facilities, inventory, fleet and supply requests, and the incidents router coordinates dispatch across them. Dashboard routes read those records for the map, analytics, audit, notifications, and live streams. Pydantic models validate incoming requests and generally reject unknown fields. Use the running server's `/docs` and `/openapi.json` for request details. The frontend contract in the root docs describes an earlier proposal, including a different server directory and deployment stack. [Application](../sehrms/app.py) · [Input schemas](../sehrms/models.py) · [Frontend proposal](../../docs/FRONTEND_API_CONTRACT.md)

**Persistence and consistency.** SQLite stores users and sessions, facilities, ambulances, inventory, incidents, requests, holds, audit entries, notifications and email-delivery state. A user has a primary role and can select additional scoped roles for a session. An ambulance has a base position, current position and duty/response status. A facility owns inventory rows; each blood lot also has a component and expiry. A hold belongs to one incident or one supply request. Availability for usable stock is total minus occupied minus reserved. Write transactions serialize competing claims. Allocation, holds, audit records and notices commit together, so a failed blood reservation also rolls back the attempted bed and unit assignment. Version checks separately protect staff from overwriting a newer inventory count. [Schema](../sehrms/schema.sql) · [Database access](../sehrms/db.py)

**Asynchronous work and operation.** The default demo runs one API worker with a persistent SQLite file in WAL mode. Login and public report rate limits keep counters in process memory. WebSocket and SSE readers poll committed changes and recheck sessions. Email is optional: the API enqueues delivery records and a separate process sends via STARTTLS and records attempts. Address lookup requires a configured geocoder. The local demo can exercise dispatch with coordinates and in-app notifications alone. The opt-in seed creates eight synthetic hospitals, two blood banks and two crews; the backend uses the password selected at seed time. The Dockerfile packages the backend. A deployed SPA still needs static hosting, client-side route fallback, API forwarding and persistent storage for the database. [Setup and demo](../README.md) · [Mail worker](../sehrms/mail.py)

## Connection and shared client changes

1. **Choose one public API prefix.** Vite normally serves the browser at `http://localhost:5173`. The client falls back to `http://localhost:8080`; the documented API listens on `http://127.0.0.1:8000` with root-relative routes. Recommended browser URL: `/api/auth/login`. Upstream URL after proxy rewriting: `http://127.0.0.1:8000/auth/login`. Put the prefix in one place so calls cannot accidentally construct `/api/api/...`. Configure the Vite development proxy and the deployment reverse proxy consistently, including WebSocket upgrades and unbuffered SSE.
2. **Make mock selection explicit.** Replace the source-code toggle with an environment setting. Use mocks when developing fixture screens and a deliberately selected API mode for integration. An unreachable server in API mode should produce a visible failure. Falling back to fixtures would make an unsuccessful dispatch look successful.
3. **Handle transport centrally.** Attach the bearer token to protected requests. Parse JSON on responses with bodies, handle 204 logout without JSON parsing, and retain the HTTP status plus FastAPI's `detail`. Render a 422 field-error list alongside its inputs. A 401 on a protected request ends the local session; a 403 explains missing scope; a 409 prompts a refresh before another edit; a 429 respects the retry interval. Clear loading indicators in a finally block and retain entered values after failure.
4. **If the deployment requires distinct origins**, configure an explicit CORS allowlist in FastAPI, including the actual frontend origin, GET/POST/PUT/PATCH/DELETE, and the Authorization, Content-Type and X-Report-Token headers. Verify an actual browser preflight. A same-origin proxy can avoid this dependency.

## Endpoint decisions for all eight frontend calls

Paths on the right are the server's native paths, before any browser proxy prefix.

| Frontend service and current HTTP call | Backend contract | Recommended owner and change |
| --- | --- | --- |
| `loginRequest` · POST /api/auth/login | POST /auth/login accepts email/password and returns access_token, token_type and expires_in. GET /auth/me returns the session identity and scope. | Frontend: complete the two-step login before routing. Call POST /auth/logout when signing out. |
| `getHospitals` · GET /api/hospitals | GET /public/hospitals takes latitude, longitude and optional bed/radius_km. GET /map supplies markers before the user selects a location. GET /facilities/{id}/inventory supplies authorized counts. | Frontend: replace one shared hospital-list function with public finder, map, and staff inventory reads. |
| `getAmbulances` · GET /api/ambulances | GET /ambulances requires a session and returns vehicles visible to that role, including name, unit_type, status and coordinates. | Frontend: use this for staff. Remove the landing page dependency or add the aggregate described below. |
| `updateHospital` · PATCH /api/hospitals/{id} | PUT /facilities/{id}/inventory accepts an item, total, occupied and version. A blood lot also needs its expiry and component. | Frontend: load and edit individual inventory rows. Backend: consider a batch operation only for an atomic multi-row Save. |
| `updateAmbulanceStatus` · PATCH /api/ambulances/{id}/status | PUT /ambulances/{id}/duty accepts idle or out_of_service. PATCH /incidents/{id}/status advances an assigned response. | Frontend: separate shift availability from response actions. Derive the unit ID from the authenticated session. |
| `createIncident` · POST /api/incidents | POST /incidents creates a report and returns id, status and tracking_token. Triage, matches and assignment are separate operations. | Frontend: split public reporting from the authenticated dispatch desk. Replace the local confirm button with a server mutation. |
| `getAuditLogs` · GET /api/audit | GET /audit requires platform admin and returns created_at, actor ID, entity, entity_id, action and before/after state. | Frontend: give admins an audit route. Dispatchers can inspect authorized incident timelines. |
| `getIncidentStats` · GET /api/analytics/incidents | GET /analytics returns scoped aggregates including demand_by_day and incidents_by_type. | Frontend: transform maps into sorted chart series. Backend: add priority-by-day totals if the critical series remains a requirement. |

### Authentication and dashboard routing

The mock login returns `{token,user}`; the React context persists this object in `localStorage` and currently signs out locally. Treat the real token as opaque. Populate the display model from `/auth/me` and revalidate restored sessions. Map `driver` to the operator dashboard, `hospital` to hospital operations, and `dispatcher` to the dispatch desk. Use `manage_staff` for management controls and the server's `facility_id` and `ambulance_id` for scoped reads. Use email for an identity label until the API supplies a display name. Define landing pages for admin, bank, viewer and citizen so a valid login never navigates to an undefined route. Invalidate prior-role data after switching roles. Keep all resource authorization in FastAPI.

Remove the frontend's hardcoded demo credential hints in connected mode. Use the seeded identities and operator-selected password from the backend quick start. JWT decoding, bcrypt conversion and duplicate user seeding are unnecessary for this integration.

### Hospitals, coordinates and inventory

Public screens currently expect `area, lat, lng, totalBeds, availableBeds, icuAvailable, oxygen`. The finder returns `id, name, latitude, longitude, distance_km, availability, updated_at`. Show the coarse availability and timestamp; use the supplied distance. Keep manual area selection when device permission is declined. Submit the selected area's coordinates. Separate a successful empty search from a request failure. A blood finder can reuse the interaction with `GET /public/blood-banks`, group and component; URL-encode positive blood groups.

The staff editor can show total, occupied, reserved and available for each general bed, ICU or equipment item. For example, an ICU row with total 8, occupied 4 and reserved 1 has 3 available. Sending an edit that sets occupied to 5 should leave 2 available. Send the version read with that row. If someone reserves another bed before Save, reload on 409 and show the new counts before resubmission. Oxygen is a quantity; switching a boolean off cannot say how many units are occupied or reserved.

### Incident reporting, matching and dispatch

Translate the frontend form deliberately. Suggested kind mappings are Road accident → trauma, Cardiac emergency → cardiac, Breathing difficulty → respiratory, Stroke → neurological, Burns → burns and Other → other. Map lat/lng to latitude/longitude. Drop UI-only areaId. Use `bed: "icu"` for an ICU requirement and `equipment: "oxygen"` for oxygen. An absent bed requirement and an explicit general-bed requirement produce different candidates. Ask which is needed. Use canonical priority choices minor, urgent and immediate in the form with plain-language labels. Have the dispatcher confirm reported priority; a severity selection alone should not silently impose a transport requirement.

Example requests and response shape for the connected flow (IDs and token below are illustrative):

```text
POST /incidents
{"kind":"trauma","priority":"urgent","latitude":22.57,"longitude":88.36,"bed":"icu"}
→ 201 {"id":42,"status":"reported","tracking_token":"<report secret>"}

GET /incidents/42/status    X-Report-Token: <report secret>
→ {"id":42,"status":"reported"}

PATCH /incidents/42/triage  Authorization: Bearer <dispatcher token>
{"priority":"urgent","unit_type":"advanced"}

GET /incidents/42/matches   Authorization: Bearer <dispatcher token>
→ ranked arrays named hospitals, ambulances and blood_banks

POST /incidents/42/assign   Authorization: Bearer <dispatcher token>
{"hospital_id":1,"ambulance_id":1}
```

The mock returns a best hospital and ambulance immediately, plus two alternatives. Its critical-case rule prefers ALS with a fallback. In the API, specifying an advanced unit filters out other types. Show empty candidate lists and let dispatch revise requirements deliberately. Ranked results are snapshots; only a successful assignment reserves resources. Include a reason when overriding the nearest suitable candidate. On 409, refetch the incident and matches. If a response times out after submission, check the incident status before offering another assignment. The mock estimates minutes from straight-line distance at a fixed 30 km/h. Label that as a rough estimate or display distance alone.

Give the reporter a receipt and token-based status view. Allow scene correction before assignment. Keep the dispatcher queue, candidate locations and assignment controls behind login. Persisting the result of clicking Confirm only in React state currently allows a refresh to lose the apparent dispatch.

### Crew, location and handover

Display idle, out-of-service and active response stages distinctly. Use the incident's confirmed status to offer the next action: assigned → en_route → on_scene → transporting → at_hospital → handover → resolved. The backend also handles cancellation, unreachable scenes, on-scene resolution and responses without an ambulance. Reassignment before departure and changing destination during a response use separate endpoints. A destination change transfers the hospital reservation and preserves the crew and blood allocation. Handover consumes the applicable reservations; closing the response releases the unit.

The public finder already accepts a device position. The operator dashboard needs its own active-call GPS flow. Send `PUT /ambulances/{id}/location` with latitude, longitude and preferably an offset-aware observed_at. Start after an assignment is confirmed, stop on handover, cancellation, logout or component unmount, and display the last accepted update. Handle permission denial and offline state without blocking the crew from updating the incident stage. A stale fix can return 409 and a future timestamp can return 422. Never convert a failed fix into a fabricated location.

### Audit, analytics and live updates

Render timestamps and entity references from the audit row. Derive a human-readable summary from the action and changed fields, and display an explicit system actor when appropriate. The current row lacks the historical actor name and role requested by the mock. If historical attribution at that level becomes required, capture it at write time; resolving a user's current role later can mislabel past actions.

For charts, turn incidents_by_type into label/count pairs. Convert demand_by_day into a chronological seven-day window and fill absent dates with zero within the selected scope. Define the reporting timezone and whether “critical” means original reported priority or confirmed triage priority before adding the series. An unavailable metric should display as unavailable. The backend also supplies response-time samples, occupancy trends, blood demand/issues and notification totals.

Use WebSocket `/live` or SSE `/events` to refresh authorized HTTP reads. The protocol sends a ready message followed by refresh notices; the frontend proposal assumed full updated records per named event. Subscribe, wait for ready, fetch the initial snapshot, and refetch the affected collection on change. Repeat on reconnect or role switch. For authenticated browser WebSockets, use the documented subprotocol and first-frame token exchange. For authenticated SSE, use a client capable of sending a bearer header. Avoid putting credentials in URLs. [Transport details](api.md#live-updates-and-delivery)

## Existing capabilities that need UI coverage

- **Blood stock and sharing.** Banks maintain lots by group, component and expiry. Approval reserves eligible stock earliest-expiry first. A supplier can record cumulative partial fulfilment; cancellation releases the undelivered balance. Build separate requester and supplier queues using GET/POST /requests and PATCH /requests/{id}. Show requested, delivered and outstanding units.
- **Notifications.** GET /notifications, acknowledgement, preferences and delivery status support an inbox. Show in-app delivery independently from optional SMTP delivery. A failed email should not roll back a completed assignment.
- **Administration.** User provisioning, activation, scoped membership and role selection already exist. Managers can maintain permitted profiles and inspect facility history. Start with role-aware navigation and read views, then add authorized editing.
- **Operations.** GET /health checks database access. Preserve the database volume across restarts and run the mail worker against the same database. Keep a single API worker for the initial demo. Before scaling out, review SQLite write contention, per-process rate limits, stream polling, schema migrations and restore procedures.

## Backend changes worth considering

| Priority and trigger | Proposed contract or behavior | Acceptance condition |
| --- | --- | --- |
| Required if frontend and API use different origins | Add environment-configured CORS origins, methods and headers. | A permitted origin can preflight login, a PUT and a report-token read. An unrelated origin receives no permission. |
| If the public home page retains fleet statistics | Add a coarse public summary such as GET /public/summary returning an aggregate fleet count. Decide whether the count means registered or on duty. | Anonymous clients receive only the documented aggregate, without vehicle IDs, positions or assignments. |
| If critical trend is retained | Extend scoped GET /analytics with a dated series containing total and immediate-priority count. | Counts reconcile with fixture incidents across midnight, empty days and organization scopes. |
| If one Save covers multiple inventory rows | Add a batch inventory write accepting each row's expected version in one transaction. | A conflict in any row leaves every row unchanged and identifies what to reload. |
| As the frontend contract stabilizes | Add explicit response models for heavily consumed routes and compare generated OpenAPI with frontend client types in CI. | Removing a consumed field or changing an enum fails a contract check before merge. |

## Delivery and verification order

1. **Transport and identity.** Configure proxying, API mode and the request helper. Smoke-test login, refresh, expiry and logout in a real browser with a disposable seeded database. Verify that a hospital account cannot edit another hospital and a dispatcher cannot open the platform audit log.
2. **Public reads and reporting.** Connect the finder, location fallback and receipt. Test empty results, malformed coordinates, a wrong tracking token and a scene correction. Inspect responses to confirm that no precise fleet positions or protected counts reach public pages.
3. **Dispatch and crew.** Open separate dispatcher and driver sessions. Report, triage, match, assign, send a location and progress to handover. Race two dispatchers for the same unit; only the winner should see success. Reload each screen and verify the same persisted state.
4. **Inventory and live delivery.** Open two hospital tabs, reserve a bed, then submit an edit with an older version. Verify conflict recovery and correct remaining capacity. Disconnect and reconnect the live channel and check the recovered snapshot.
5. **Reporting and remaining modules.** Connect scoped analytics, audit, blood requests and the inbox. Check partial fulfilment, cancellation, acknowledgement and empty charts. Replace provisional examples in the frontend contract with links to the agreed schemas.

Run the existing backend tests from `backend/` with `.venv/bin/python -m pytest -v`. The existing suite covers basic and edge behavior and includes a Uvicorn demo scenario. Add browser tests for the cross-layer flows above with mock mode disabled. Retire this document once the connected flows pass, product decisions have owners, and the durable frontend setup and backend API guides describe the same release.
