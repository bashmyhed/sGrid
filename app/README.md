# sGrid browser application

The React application uses the FastAPI server by default. Run the [backend setup and seed](../backend/README.md) first. With the API listening on 127.0.0.1:8000, run these commands from this directory using Node 24 and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, normally http://localhost:5173. The browser sends HTTP and WebSocket requests under the same-origin /api prefix. Vite strips the prefix and forwards them to FastAPI. Set SEHRMS_UPSTREAM in the Vite server environment to select another upstream. When API requests fail, the connected app displays the error.

## First connected run

1. Open Find care and search for hospitals or blood banks using an area, coordinates or device location. Home shows the count of on-duty vehicles, including active assignments.
2. Report an incident. Save the private tracking token and use Check status on the receipt. The current receipt survives a reload in the same tab.
3. In a separate browser session sign in as dispatch@demo.invalid with the seed password. Confirm the reported priority, select suitable resources, and assign. The API asks for an override reason when selecting a lower-ranked candidate.
4. Sign in as the assigned driver, advance the response and optionally share device GPS during the call. Device geolocation requires localhost or HTTPS and user permission. Denying permission leaves the stage controls available.
5. Hospital and bank dashboards edit one versioned inventory row at a time. Supply requests track cumulative deliveries. Analytics displays incident type and daily report counts. Platform audit requires the admin role. The inbox supports acknowledgement and email preferences.

Tokens are scoped to a browser tab and revalidated on reload. Logout revokes the session. Authorization and resource reservations are enforced by the API. A WebSocket ready or refresh message triggers authorized snapshot reads; reconnecting retrieves current data.

## Distribution and checks

`npm run build` writes the SPA to dist. The frontend Dockerfile builds the connected bundle and serves it using nginx.conf. On the container network the service name backend must resolve to the API on port 8000. The proxy forwards WebSocket upgrades and streams SSE without buffering. For separate-origin deployments the backend supports SEHRMS_CORS_ORIGINS, a comma-separated allowlist. The default frontend uses the same-origin proxy.

Set VITE_USE_MOCK=true explicitly at Vite startup or build time for the isolated legacy fixture screens. Mock credentials appear only in that mode. Incident reporting and dispatch require connected mode.

```sh
npm run lint
npm run contract
npm run typecheck
npx playwright install chromium
npm run test:browser
```

Contract generation and browser tests expect the development environment at ../backend/.venv. The browser suite starts a private seeded database and servers on loopback ports 18100 and 15173. To use an installed Chromium browser set CHROMIUM_PATH to its executable. CI regenerates the frontend types from OpenAPI and checks for drift.
