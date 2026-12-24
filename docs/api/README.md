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

### Restaurants

Approved restaurants are public. `:id` can be the id or the slug.

| Endpoint                              | Purpose                                              |
| ------------------------------------- | ---------------------------------------------------- |
| `GET /restaurants`                    | Restaurants, near a point if one is given, in pages  |
| `GET /restaurants/:id`                | One restaurant, its branches, and which are open now |
| `GET /restaurants/:id/menu?branchId=` | Its menu, including what is sold out at that branch  |
| `GET /restaurants/:id/reviews`        | Its reviews, newest first, in pages                  |
| `GET /search/suggestions`             | Cuisines, restaurants and dishes for a search box    |
| `GET /search/dishes`                  | Dishes, in pages                                     |
| `GET /places?search=`                 | Areas by name or PIN code                            |
| `GET /places/nearest`                 | The area closest to a point                          |
| `GET /images/:id`                     | A picture                                            |

Send `latitude` and `longitude` together. Lists then hold only what is delivered there. The OpenAPI
page lists every filter. These endpoints allow 600 requests a minute per address, because many phones
share one.

Anyone signed in can use these:

| Endpoint                                          | Purpose                    |
| ------------------------------------------------- | -------------------------- |
| `GET /favourites`                                 | Your favourite restaurants |
| `PUT`, `DELETE /favourites/:id`                   | Add or remove one          |
| `GET`, `PUT`, `DELETE /restaurants/:id/my-review` | Your review                |

`PUT …/my-review` answers `PHONE_REQUIRED` without a verified phone number, and `OWN_RESTAURANT` for
your own restaurant.

The rest needs `restaurant:manage`, and works on the signed-in owner's own restaurant. Only
onboarding is open to anyone signed in.

| Endpoint                                                       | Purpose                                |
| -------------------------------------------------------------- | -------------------------------------- |
| `POST /restaurant/onboarding`                                  | Register a restaurant and become owner |
| `GET`, `PATCH /restaurant/profile`                             | Details, status and missing steps      |
| `PUT`, `DELETE /restaurant/profile/cover`                      | Cover picture                          |
| `PUT /restaurant/documents/:type`                              | Supply a document                      |
| `POST /restaurant/submit`                                      | Send for approval                      |
| `GET`, `POST /restaurant/branches`                             | List and add branches                  |
| `PATCH`, `DELETE /restaurant/branches/:id`                     | Change, pause or close a branch        |
| `PUT /restaurant/branches/:id/hours`, `/holidays`              | Replace opening hours or closed dates  |
| `PUT /restaurant/branches/:id/menu-items/:itemId/availability` | Sold out at one branch                 |
| `GET /restaurant/menu`                                         | The whole menu                         |
| `POST /restaurant/menu-categories`, `PATCH`, `DELETE /:id`     | Categories                             |
| `POST /restaurant/menu-items`, `PATCH`, `DELETE /:id`          | Food items, variants and add-ons       |
| `PUT`, `DELETE /restaurant/menu-items/:id/image`               | Food picture                           |

To use a file: `POST /uploads`, `PUT` the file to the returned `url` with the same content type, then
send `uploadId` to the endpoint that uses it. Each upload works once, within 15 minutes.

| Endpoint                                                                | Permission           |
| ----------------------------------------------------------------------- | -------------------- |
| `GET /admin/restaurants`, `/:id`                                        | `restaurants:read`   |
| `POST /admin/restaurants/:id/approve`, `reject`, `suspend`, `reinstate` | `restaurants:review` |
| `PUT /admin/restaurants/:id/documents/:documentId/review`               | `restaurants:review` |
| `POST /admin/restaurants/:id/documents/:documentId/open`                | `restaurants:review` |
| `GET`, `POST /admin/cuisines`, `PATCH /:id`                             | `cuisines:manage`    |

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
