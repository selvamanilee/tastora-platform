# API conventions

Base path `/api/v1`. The reference is generated from code: `/api/docs` (Swagger) and
`/api/docs-json` (OpenAPI).

| Endpoint             | Purpose                                                |
| -------------------- | ------------------------------------------------------ |
| `GET /health`        | Liveness. 200 while the process runs                   |
| `GET /health/ready`  | Readiness. 503 unless PostgreSQL and Redis answer      |
| `GET /health/status` | State of each service, for status displays. Always 200 |
| `GET /cuisines`      | Active cuisines in display order                       |

## Errors

Every error has the same body, defined by `ApiErrorBody` in `@tastora/types`:

```json
{ "error": { "code": "NOT_FOUND", "message": "Cannot GET /api/v1/nope", "requestId": "…" } }
```

`requestId` matches the `x-request-id` header and the server logs. Unexpected failures never reveal
their cause; look it up in the logs.

## Input

A global `ValidationPipe` rejects properties that a DTO does not declare. Rate limit: 120 requests a
minute per client address, except `/health` and `/health/ready`.

## Socket.IO

Same host, default path. The origin is checked on every connection, WebSocket included.

| Event          | Sent          | Payload          |
| -------------- | ------------- | ---------------- |
| `system.ready` | On connection | `{ serverTime }` |
