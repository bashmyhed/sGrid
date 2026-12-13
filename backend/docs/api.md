# API guide

All paths are relative to the API origin. The local default is `http://127.0.0.1:8000`. Explore the generated schemas at [Swagger UI](http://127.0.0.1:8000/docs) or download [OpenAPI JSON](http://127.0.0.1:8000/openapi.json). Use synthetic operational descriptions in the demo. For an actual emergency, contact local emergency services.

## User and driver locations

Send WGS84 decimal degrees as separate `latitude` and `longitude` fields. Latitude ranges from −90 to 90 and longitude from −180 to 180. Zero and the endpoints are valid.

- **Search from a user's position.** `GET /public/hospitals?latitude=22.57&longitude=88.36&bed=icu&radius_km=10` returns suitable facilities in distance order with coarse availability and the last inventory update. For blood, use `/public/blood-banks` with `group` and optionally `component`. URL-encode the plus sign in positive blood groups, for example `group=O%2B`. An empty list means no matching stock in range. These queries are transient.
- **Report a scene.** `POST /incidents` accepts the user's coordinates in JSON. Save the returned `id` and secret `tracking_token`. Read the coarse status at `GET /incidents/{id}/status` with the `X-Report-Token` header. Use the same header with `PUT /incidents/{id}/location` to correct the scene coordinates before assignment. The scene location persists with the incident.
- **Update a driver.** `PUT /ambulances/{id}/location` accepts a bearer-authenticated fix from that unit's crew during an active response. Supply `observed_at` as an optional timestamp with a UTC offset for delayed GPS packets. A fix predating assignment or the current fix returns 409. A future timestamp returns 422. On closing the response, the unit returns to its configured base position.
- **Look up an address.** When an operator sets `SEHRMS_GEOCODER_URL` to their Nominatim service's base URL, `POST /public/geocode` accepts `{"address":"Demo square"}` and returns up to three candidate coordinate pairs. The address is sent to the configured provider. Select one result for the finder or incident. An unconfigured service returns 503.

A reporter can create an incident without logging in.

```sh
curl -sS http://127.0.0.1:8000/incidents \
  -H 'Content-Type: application/json' \
  -d '{"latitude":22.57,"longitude":88.36,"kind":"trauma","priority":"urgent","bed":"icu","unit_type":"advanced"}'
```

During the assignment, send a driver fix with the access token obtained from the driver's login.

```sh
curl -sS -X PUT http://127.0.0.1:8000/ambulances/1/location \
  -H "Authorization: Bearer ${DRIVER_TOKEN}" \
  -H 'Content-Type: application/json' \
  -d '{"latitude":22.572,"longitude":88.362}'
```

## Identity and organizations

`POST /auth/login` takes `email` and `password` and returns an eight-hour bearer token. Use it in the Authorization header, or paste it into **Authorize** in Swagger UI. `GET /auth/me` returns the current role and scope. `POST /auth/logout` revokes the session. Passwords use salted scrypt hashes. The database holds digests of access tokens and public tracking secrets.

Platform administrators register facilities and vehicles and manage users. Facility staff update inventory in their organization. A facility manager with `manage_staff` can maintain that facility's profile, create staff and manage primary memberships within its scope. Viewers have read access. Dispatchers can read operational inventories and allocate resources. Drivers update their own assigned unit. Citizens see public resources and their own notifications.

Use `POST /users` to create an identity, `PATCH /users/{id}` to change active status, and `PUT /users/{id}/membership` to change its primary membership. Login uses the primary role. Platform administrators can grant and revoke additional scoped roles under `/users/{id}/roles`. A signed-in user can inspect `GET /auth/roles` and select a role for the current session with `PUT /auth/roles/{role_id}`. Role ID 0 selects the primary role. Deactivation revokes all sessions. Revoking an additional role invalidates sessions using it.

## Hospitals, equipment and blood

Administrators register a facility with `POST /facilities`. Authorized staff can fetch its profile, inventory and change history under `/facilities/{id}`. Read an inventory row before replacing its counts with `PUT /facilities/{id}/inventory`. Send the returned `version`, or 0 to create a row. A 409 means the counts changed or the requested capacity would displace a reservation. Fetch the latest row before retrying.

A hospital row represents one bed category or equipment type. A blood lot is keyed by bank, group, component and expiry date. Components include whole blood, red cells, platelets and plasma. Available units exclude occupied and reserved units. Blood is eligible through its expiry date. Allocation draws from the earliest eligible expiry first. A low-stock notification is generated for bank staff when a stock change leaves two or fewer available units of a group and component.

Create an inter-facility request with `POST /requests`. Supply `supplier_id`, `item`, `units`, and optionally `component`, `urgency`, and an operational `reason`. The signed-in account determines the requesting organization. Both parties can retrieve their requests with `GET /requests`.

The supplier uses `PATCH /requests/{id}` to approve, decline, fulfil or mark the request expired. Approval reserves stock. For partial deliveries, send `{"status":"partially_fulfilled","fulfilled_units":2}`, where the count is the cumulative amount delivered. Full delivery consumes the remaining reservation. Requester cancellation releases undelivered stock. Bed fulfilment records occupancy at the supplier. Transferred equipment and inter-bank blood appear at the destination, with the original blood component and expiry.

## Dispatch and audit

1. A citizen, dispatcher, hospital or crew reports an incident. The dispatcher reviews its location, priority and requirements using `PATCH /incidents/{id}/triage`. Omitted optional triage fields keep their previous values.
2. `GET /incidents/{id}/matches` ranks idle units by type and distance, hospitals by capacity for all requested items, and banks by unexpired stock of the requested group and component. Distances are great-circle kilometres. Ties use stable IDs. The dispatcher chooses the resources.
3. `POST /incidents/{id}/assign` reserves the ambulance, bed, equipment and blood together. Supply a `reason` when selecting a lower-ranked suitable candidate. The audit records the candidate order and selection. An unavailable resource returns 409. A pre-departure assignment can be replaced atomically with `PUT /incidents/{id}/assignment`. When the destination is decided on scene or changes during transport, use `PUT /incidents/{id}/destination` with the receiving hospital, required bed or equipment, and a reason. The change moves the hospital reservation while preserving the crew and blood allocation.
4. Advance the response through `PATCH /incidents/{id}/status`. The transport sequence is `assigned → en_route → on_scene → transporting → at_hospital → handover → resolved`. A receiving hospital can confirm handover. A response without an ambulance can proceed from assignment to handover. Cancellation, inability to reach the scene, and on-scene resolution are available at the appropriate stages.
5. Handover converts held beds and equipment to occupied counts and issues blood. Cancellation releases outstanding holds. Closing the incident frees the unit. Crews can mark idle units out of service or back in service with `PUT /ambulances/{id}/duty`.

`GET /incidents/{id}/timeline` returns timestamped incident changes to authorized staff. `GET /audit` is the platform administrator's log, optionally filtered by `entity` such as `dispatch` or `inventory`. `GET /analytics` serves scoped incident counts, report-to-scene response times, daily demand, coarse heatmap cells, inventory trends, blood demand and issues, and in-app delivery totals. A missing response-time sample is represented as JSON null.

## Live updates and delivery

Fetch `GET /map` for role-scoped markers. The public map contains facility markers with coarse availability. Operational views add permitted incidents and ambulances. The crew view shows its current assignment and destination. Banks see their own location and facilities with open supply requests.

Connect to WebSocket `/live` and wait for `{"type":"ready"}`, then fetch the initial HTTP snapshot. A `refresh` message identifies a resource collection to refetch. A native client can send its bearer header in the handshake. A browser can request subprotocol `sehrms.session` and send the bearer token alone as its first text frame. A connection without credentials receives public availability refreshes. Reconnect and refetch the snapshot after disconnection. The HTTP fallback, `GET /events`, uses SSE with the same event shape. The server checks committed changes and session validity every half second.

`GET /notifications` returns the caller's inbox. Use `POST /notifications/{id}/ack` to record acknowledgement and `GET /notifications/delivery` to inspect delivery status. Platform administrators can inspect delivery records across recipients. Signed-in reporters receive status updates in their inbox. Anonymous reporters use their tracking token.

Email delivery uses an optional SMTP worker. Set `SEHRMS_SMTP_HOST` and `SEHRMS_MAIL_FROM` for the API and worker. Configure `SEHRMS_SMTP_PORT` (default 587), `SEHRMS_SMTP_USER` and `SEHRMS_SMTP_PASSWORD` for the relay as needed. Start the worker with `.venv/bin/python -m sehrms.mail` against the same database. It uses STARTTLS, prioritizes high-priority messages, and retries transient failures up to five attempts. SMTP acceptance is recorded as `sent`. Recipient preferences are available at `PUT /notifications/preferences`. The demo uses reserved `.invalid` addresses and in-app delivery by default.

## Errors and implementation scope

HTTP 401 indicates a missing, invalid or expired session. A 403 indicates insufficient scope. A 404 covers missing records and private records concealed from the caller. A 409 covers state transitions, stale inventory versions and allocation conflicts. A 422 identifies invalid input. Login and public incident submissions are limited to 30 per minute per client address for each action. A 429 includes a retry interval.

The backend implements the demonstrator with SQLite, application-side distance calculations and a database-backed live feed. The seed is synthetic and can be edited through normal inventory and dispatch operations. SMS, mobile push, route optimization, demand forecasting and external hospital feeds are outside this implementation. The frontend supplies map tiles and device GPS. The integration tests exercise SMTP retries and address parsing with test doubles.

## Connected browser deployment

The React client uses the native routes above through a same-origin proxy. For example, its browser login URL is `/api/auth/login` and the forwarded FastAPI route is `/auth/login`. The proxy also forwards WebSocket upgrades for `/api/live` and SSE for `/api/events`. Operators who separately expose the HTTP API to a browser on another origin can set `SEHRMS_CORS_ORIGINS` to a comma-separated list of allowed origins. The same-origin configuration needs no CORS setting.

`GET /public/summary` returns a single integer, for example `{"on_duty":2}`. It counts idle and assigned crews and excludes out-of-service vehicles. Public responses omit vehicle identities and positions. The dispatcher confirms the reported priority through the triage endpoint before making an assignment.

The connected dashboard displays daily demand and counts by type. Inventory saves use one row and its version. Audit labels use an actor ID or System. See the [frontend setup and browser checks](../../app/README.md).
