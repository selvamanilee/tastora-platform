# API conventions

Base path `/api/v1`. The reference is generated from code: `/api/docs` (Swagger) and
`/api/docs-json` (OpenAPI).

| Endpoint             | Purpose                                                |
| -------------------- | ------------------------------------------------------ |
| `GET /health`        | Liveness. 200 while the process runs                   |
| `GET /health/ready`  | Readiness. 503 unless PostgreSQL and Redis answer      |
| `GET /health/status` | State of each service, for status displays. Always 200 |
| `GET /cuisines`      | Active cuisines in display order                       |

### Accounts

Every request that signs in, refreshes or signs out must send `x-tastora-app`: `customer`, `partner`,
`delivery` or `admin`. Send the access token as `Authorization: Bearer <token>`.

| Endpoint                     | Purpose                                                  |
| ---------------------------- | -------------------------------------------------------- |
| `POST /auth/register`        | Create a customer account and sign in                    |
| `POST /auth/login`           | Sign in with email and password                          |
| `POST /auth/send-otp`        | Text a code to a phone                                   |
| `POST /auth/verify-otp`      | Sign in with the code. Creates a customer on first use   |
| `POST /auth/refresh`         | New access token, using the refresh cookie               |
| `POST /auth/logout`          | End this session                                         |
| `GET`, `PATCH /auth/me`      | Read the signed-in user, or change the name              |
| `PUT /auth/me/phone`         | Set the phone number, proved by a code                   |
| `GET /auth/sessions`         | Everywhere you are signed in                             |
| `DELETE /auth/sessions/:id`  | Sign out one of them                                     |
| `GET /admin/users`           | Search users. Needs `users:read`                         |
| `PUT /admin/users/:id/roles` | Replace someone else's roles. Needs `users:manage-roles` |

| Limit                       | Allowance                                             |
| --------------------------- | ----------------------------------------------------- |
| Codes sent to one phone     | One every 30 seconds, five an hour                    |
| Codes sent from one address | 20 an hour                                            |
| Wrong guesses at a code     | Five, then it stops working                           |
| Password attempts           | 10 per account and address, 50 per account, in 15 min |

## Errors

Every error has the same body, defined by `ApiErrorBody` in `@tastora/types`:

```json
{ "error": { "code": "NOT_FOUND", "message": "Cannot GET /api/v1/nope", "requestId": "…" } }
```

`requestId` matches the `x-request-id` header and the server logs. Unexpected failures never reveal
their cause; look it up in the logs.

## Input

Bodies and queries are checked by strict schemas from `@tastora/schemas`: an unexpected property is an
error. Rate limit: 120 requests a
minute per client address, except `/health` and `/health/ready`.

## Socket.IO

Same host, default path. The origin is checked on every connection, WebSocket included.

| Event          | Sent          | Payload          |
| -------------- | ------------- | ---------------- |
| `system.ready` | On connection | `{ serverTime }` |
