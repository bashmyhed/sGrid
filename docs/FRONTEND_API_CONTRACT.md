# Frontend API contract

The React client consumes the FastAPI contract through the same-origin /api proxy. The live application exposes OpenAPI at /openapi.json on the backend and /api/openapi.json through the proxy.

- [Frontend setup, modes and end-to-end checks](../app/README.md)
- [Backend endpoints, schemas and workflow rules](../backend/docs/api.md)
- [Generated frontend API types](../app/src/connected/api-types.d.ts)
