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

| Endpoint                    | Purpose                                                |
| --------------------------- | ------------------------------------------------------ |
| `POST /auth/register`       | Create a customer account and sign in                  |
| `POST /auth/login`          | Sign in with email and password                        |
| `POST /auth/send-otp`       | Text a code to a phone                                 |
| `POST /auth/verify-otp`     | Sign in with the code. Creates a customer on first use |
| `POST /auth/refresh`        | New access token, using the refresh cookie             |
| `POST /auth/logout`         | End this session                                       |
| `GET`, `PATCH /auth/me`     | Read the signed-in user, or change the name            |
| `PUT /auth/me/phone`        | Set the phone number, proved by a code                 |
| `POST /auth/me/email-code`  | Email a code to your address                           |
| `PUT /auth/me/email`        | Confirm the address, or add one, with the code         |
| `GET /auth/sessions`        | Everywhere you are signed in                           |
| `DELETE /auth/sessions/:id` | Sign out one of them                                   |

| Limit                       | Allowance                                             |
| --------------------------- | ----------------------------------------------------- |
| Codes to one phone or email | One every 30 seconds, five an hour                    |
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

`PUT …/my-review` answers `ORDER_REQUIRED` until an order from there has been delivered to you, and
`OWN_RESTAURANT` for your own restaurant. `canReview` in the answer to `GET` says it beforehand.

### Cart and checkout

Anyone signed in can use these, for their own cart, addresses and orders. Anyone else's read as not
found. Every cart endpoint except `validate` answers with the whole cart at current prices, or `null`.

| Endpoint                          | Purpose                                  |
| --------------------------------- | ---------------------------------------- |
| `GET`, `DELETE /cart`             | Read or empty the cart                   |
| `POST /cart/items`                | Add a dish with its variant and add-ons  |
| `PATCH`, `DELETE /cart/items/:id` | Change the quantity, or remove a line    |
| `PUT`, `DELETE /cart/coupon`      | Use a coupon, or stop. 20 tries a minute |
| `POST /cart/validate`             | Only what stops the cart being ordered   |
| `GET`, `POST /addresses`          | List and add addresses                   |
| `PUT`, `DELETE /addresses/:id`    | Replace or remove one                    |
| `POST /checkout/quote`            | The full bill for one address            |
| `POST /checkout`                  | Place the order                          |

No request carries a price to charge. `POST /checkout` sends `expectedTotalPaise`, the total the
customer saw, only so that the API can refuse when its own total differs. It also needs an
`idempotencyKey`, a UUID made once for each intended order. Send the same key when retrying: the answer
is the order it already made.

| Error                                                                                                               | Meaning                                                                                    |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `CART_FROM_ELSEWHERE`                                                                                               | The cart is from another branch. Send `replace: true` to start again                       |
| `ITEM_UNAVAILABLE`, `OPTIONS_CHANGED`, `TOO_MANY`                                                                   | The dish cannot be added like this                                                         |
| `COUPON_REJECTED`                                                                                                   | The message says why                                                                       |
| `PHONE_REQUIRED`                                                                                                    | Ordering needs a verified phone number                                                     |
| `PRICE_CHANGED`                                                                                                     | Get a new quote and show it                                                                |
| `CART_EMPTY`, `RESTAURANT_UNAVAILABLE`, `RESTAURANT_CLOSED`, `ITEMS_UNAVAILABLE`, `ORDER_TOO_LARGE`, `OUT_OF_RANGE` | The cart cannot be ordered as it is. Quotes and carts list the same codes under `problems` |

### Orders

A customer's own orders. Anyone else's read as not found.

| Endpoint                   | Purpose                                                              |
| -------------------------- | -------------------------------------------------------------------- |
| `GET /orders`              | Your orders, the latest first, by `page` and `pageSize`              |
| `GET /orders/:id`          | One order: dishes, bill, payment, timeline                           |
| `GET /orders/:id/timeline` | Only its statuses, with who set each and when                        |
| `GET /orders/:id/tracking` | Who brings it, and on the way also where they are and the code       |
| `POST /orders/:id/cancel`  | Cancel, until cooking starts                                         |
| `POST /orders/:id/reorder` | Fill the cart with the same dishes. `replace: true` empties it first |

The owner's own restaurant, with `restaurant:manage`. Orders appear once they are placed.

| Endpoint                             | Purpose                                                               |
| ------------------------------------ | --------------------------------------------------------------------- |
| `GET /restaurant/orders`, `/:id`     | `stage=active` (the default) or `past`, and optionally one `branchId` |
| `POST /restaurant/orders/:id/accept` | Needs `prepMinutes`                                                   |
| `POST /restaurant/orders/:id/reject` | Turn down a new order. Needs a `reason`                               |
| `POST /restaurant/orders/:id/status` | `preparing`, then `ready`. A delivery partner does the rest           |
| `POST /restaurant/orders/:id/cancel` | Stop an accepted order. Needs a `reason`                              |

`GET /notifications` lists the latest 30 for the app you are signed in to. `POST /notifications/read`
marks everything `until` a moment as read.

| Endpoint                                | Purpose                                                                |
| --------------------------------------- | ---------------------------------------------------------------------- |
| `GET`, `PATCH /notifications/settings`  | News by email and text on or off, and the key that browsers need       |
| `POST`, `DELETE /notifications/devices` | Sign this browser up for push messages, or stop them. Ends at sign-out |

| Error                | Meaning                                                                       |
| -------------------- | ----------------------------------------------------------------------------- |
| `ORDER_MOVED_ON`     | The order's status does not allow this any more. The message says where it is |
| `CART_NOT_EMPTY`     | Reordering would empty the cart. Send `replace: true` to agree                |
| `NOTHING_TO_REORDER` | None of the dishes can be ordered now                                         |

Setting the status an order already has answers with the order and changes nothing.

### Payments

| Endpoint                             | Purpose                                                       |
| ------------------------------------ | ------------------------------------------------------------- |
| `POST /payments/create`              | Pay an order in cash, or get what Razorpay's checkout needs   |
| `POST /payments/verify`              | Confirm what Razorpay's checkout told the browser             |
| `GET /payments/:id`                  | One of your own payments, with its attempts and refunds       |
| `POST /payments/webhook/razorpay`    | For Razorpay only. Needs `x-razorpay-signature`               |
| `POST /payments/:id/refund`          | Refund all or part of an attempt. Needs `payments:manage`     |
| `GET /admin/payments`, `/:id`        | Search payments. Needs `payments:read`                        |
| `GET /admin/refunds`                 | Every refund, by status. Needs `payments:read`                |
| `GET /admin/reconciliations`         | Daily comparisons, and one with `/:id`. Needs `payments:read` |
| `POST /admin/reconciliations`        | Compare a day now. Answers 202. Needs `payments:manage`       |
| `GET`, `PUT /admin/payment-settings` | Who may pay in cash. Needs `charges:manage`                   |

`POST /payments/create` answers with the order, and with `checkout` when there is something to pay
online. Calling it again returns the same Razorpay order. No request carries an amount to charge. A
refund carries an `id`, a UUID made once for each intended refund: send the same one when retrying.

| Error                                    | Meaning                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| `ORDER_LAPSED`                           | The time to pay has passed                                             |
| `CASH_UNAVAILABLE`, `ONLINE_UNAVAILABLE` | This way of paying is not offered. The message says why                |
| `PAYMENT_CONFIRMING`                     | A payment is still being confirmed. Do not start another               |
| `PAYMENTS_UNAVAILABLE`                   | Razorpay could not be reached. Try again                               |
| `PAYMENT_NOT_VERIFIED`                   | The signature does not belong to this payment                          |
| `BAD_SIGNATURE`                          | A webhook that Razorpay did not sign                                   |
| `REFUND_TOO_LARGE`, `REFUND_EXISTS`      | More than is left to refund, or the id was used for a different refund |
| `DAY_AHEAD`                              | The day to compare has not begun                                       |

### Delivery

`POST /delivery/onboarding` is open to anyone signed in. The rest needs `delivery:work` and works on
the signed-in partner's own profile and jobs. Anyone else's job reads as not found.

| Endpoint                                      | Purpose                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `POST /delivery/onboarding`                   | Apply, and become a delivery partner                                      |
| `GET`, `PUT /delivery/profile`                | Status, vehicle, documents and what is missing                            |
| `PUT /delivery/documents/:type`               | Supply a document                                                         |
| `POST /delivery/submit`                       | Send for approval                                                         |
| `PATCH /delivery/availability`                | Go online or offline                                                      |
| `POST /delivery/location`                     | Where the partner is. Send it every 10 seconds while online or on a job   |
| `GET /delivery/jobs`                          | The one offer or job there is now, as `job`, or `null`                    |
| `POST /delivery/jobs/:id/accept`, `reject`    | Answer an offer. `reject` also gives up a job until the food is collected |
| `POST /delivery/jobs/:id/pickup`              | The food is in hand. Needs a `ready` order                                |
| `POST /delivery/jobs/:id/complete`            | Handed over. Needs the customer's `code`                                  |
| `POST /delivery/jobs/:id/fail`                | Could not be handed over. Needs a `reason`                                |
| `GET /delivery/history`, `/delivery/earnings` | Finished deliveries, and sums for today, this week and all time           |

| Endpoint                                                                      | Permission                 |
| ----------------------------------------------------------------------------- | -------------------------- |
| `GET /admin/delivery-partners`, `/:id`                                        | `delivery-partners:read`   |
| `POST /admin/delivery-partners/:id/approve`, `reject`, `suspend`, `reinstate` | `delivery-partners:review` |
| `PUT /admin/delivery-partners/:id/documents/:documentId/review`               | `delivery-partners:review` |
| `POST /admin/delivery-partners/:id/documents/:documentId/open`                | `delivery-partners:review` |
| `GET`, `PUT /admin/delivery-pay`                                              | `charges:manage`           |

| Error                                  | Meaning                                                              |
| -------------------------------------- | -------------------------------------------------------------------- |
| `OFFER_GONE`, `JOB_GONE`               | It was answered, ran out, or went to someone else                    |
| `NOT_READY`, `NOT_COLLECTED`           | The step before this one has not happened                            |
| `ALREADY_COLLECTED`                    | Too late to give it up                                               |
| `WRONG_CODE`                           | Not the customer's code. After five, 429 for up to 15 minutes        |
| `NOT_THERE_YET`                        | Too far from the address, or no recent location, to give this reason |
| `NOT_APPROVED`, `DETAILS_LOCKED`       | The application's status does not allow this                         |
| `SETUP_INCOMPLETE`, `CONTACT_REQUIRED` | Documents, or the account's name or phone number, are missing        |

### Restaurant owners

These endpoints need `restaurant:manage`, and work on the signed-in owner's own restaurant. Only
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

### Support

For the signed-in person, in the app they use. Someone else's question reads as not found.

| Endpoint                                   | Purpose                                                         |
| ------------------------------------------ | --------------------------------------------------------------- |
| `GET`, `POST /support/tickets`, `GET /:id` | Your questions. `POST` can name one of your orders as `orderId` |
| `POST /support/tickets/:id/messages`       | Write again                                                     |
| `POST /support/tickets/:id/read`           | Mark the answer as read                                         |

### Restaurant money

| Endpoint                              | Purpose                                          |
| ------------------------------------- | ------------------------------------------------ |
| `GET /restaurant/account`             | What is not settled yet, and the commission rate |
| `GET /restaurant/settlements`, `/:id` | Settlements, and the orders in one               |
| `GET /restaurant/analytics`           | Sales and earnings between `from` and `to`       |

### Administration

Lists answer with `items`, `total`, `page` and `pageSize`, and take `page`, `pageSize`, `search` and
filters. Days are Indian calendar days, such as `2026-12-24`, both included. Sent without the permission
in the last column, a request gets 403.

| Endpoint                                             | Purpose                                                          | Permission           |
| ---------------------------------------------------- | ---------------------------------------------------------------- | -------------------- |
| `GET /admin/dashboard`                               | Today, and what waits. Parts you may not see are left out        | Any staff permission |
| `GET /admin/analytics`                               | Activity by day, the best restaurants                            | `reports:read`       |
| `GET /admin/finance`                                 | The money report and its checks                                  | `reports:read`       |
| `GET /admin/exports/:name`                           | CSV: `orders`, `payments`, `refunds`, `settlements`, `transfers` | `reports:read`       |
| `GET /admin/orders`, `/:id`                          | Every order                                                      | `orders:read`        |
| `POST /admin/orders/:id/cancel`                      | Stop it before it is collected, and refund                       | `orders:manage`      |
| `POST /admin/orders/:id/release-partner`             | Take it from its partner and ask another                         | `orders:manage`      |
| `POST /admin/orders/:id/finish`                      | Say what became of a collected order                             | `orders:manage`      |
| `GET /admin/users`, `/:id`                           | Accounts                                                         | `users:read`         |
| `POST /admin/users/:id/suspend`, `reinstate`         | Close an account, or open it again                               | `users:suspend`      |
| `PUT /admin/users/:id/roles`                         | Replace someone else's roles                                     | `users:manage-roles` |
| `GET /admin/permissions`, `PUT /:role`               | What staff roles may do                                          | `permissions:manage` |
| `GET /admin/audit-log`                               | Who changed what                                                 | `audit:read`         |
| `GET /admin/branches`                                | Every branch                                                     | `restaurants:read`   |
| `PUT /admin/branches/:id/accepting-orders`           | Pause a branch, or let it go on                                  | `restaurants:review` |
| `GET /admin/reviews`, `POST /:id/hide`, `show`       | Reviews                                                          | `reviews:moderate`   |
| `GET /admin/commissions`                             | What each delivered order earned                                 | `settlements:read`   |
| `GET /admin/settlements`, `/:id`, `/due?until=`      | Settlements, and who is owed what                                | `settlements:read`   |
| `POST /admin/settlements`, `/:id/pay`, `/:id/cancel` | Work them out, record a payment, or give one up                  | `settlements:manage` |
| `POST /admin/restaurants/:id/adjustments`            | Correct what a restaurant is owed                                | `settlements:manage` |
| `GET /admin/partner-balances`                        | What partners owe or are owed                                    | `settlements:read`   |
| `POST /admin/delivery-partners/:id/transfers`        | Record money that changed hands                                  | `settlements:manage` |
| `GET /admin/support/tickets`, `/:id`, `PATCH /:id`   | Questions, who has each, and whether it is resolved              | `support:work`       |
| `POST /admin/support/tickets/:id/messages`           | Answer, or leave a note for staff with `isInternal`              | `support:work`       |
| `GET /admin/messages`, `/health`                     | Emails, texts and push messages, and how sending goes            | `messages:manage`    |
| `POST /admin/messages/:id/retry`                     | Send one that failed again                                       | `messages:manage`    |
| `GET /admin/messages/templates`, `PUT /:kind`        | The wording of each kind, and how it is sent                     | `messages:manage`    |
| `GET`, `POST /admin/coupons`, `PATCH /:id`           | Coupons                                                          | `coupons:manage`     |
| `GET`, `PUT /admin/charges`, `/commission-settings`  | Fees and taxes, and the usual commission                         | `charges:manage`     |
| `GET /admin/commission-rates`                        | Restaurants, and their own rates                                 | `charges:manage`     |
| `PUT /admin/restaurants/:id/commission`              | Give one its own rate, or `null` for the usual one               | `charges:manage`     |

Adjustments and transfers carry an `id`, a UUID made once for each: send the same one when retrying.

| Error                                  | Meaning                                                               |
| -------------------------------------- | --------------------------------------------------------------------- |
| `OWN_ACCOUNT`, `OWN_ROLES`             | Nobody can do this to themselves                                      |
| `IS_ADMIN`, `IS_STAFF`                 | Take the administrator role away first, or ask an administrator       |
| `NOT_ACCEPTED`, `NOT_ON_THE_WAY`       | The delivery is not at the step this needs                            |
| `DAY_NOT_OVER`                         | Settle up to yesterday at the latest                                  |
| `NOTHING_DUE`, `SETTLEMENT_CLOSED`     | Nothing to settle, or it was paid or given up already                 |
| `ADJUSTMENT_EXISTS`, `TRANSFER_EXISTS` | The id was used for a different amount                                |
| `TRANSFER_TOO_LARGE`                   | More than the partner owes or is owed                                 |
| `NOT_FAILED`, `UNKNOWN_FIELD`          | The message did not fail, or its wording names something unknown      |
| `TOO_MANY_ROWS`, `TOO_MANY_QUESTIONS`  | Choose fewer days, or wait for answers to the questions that are open |

## Errors

Every error has the same body, defined by `ApiErrorBody` in `@tastora/types`:

```json
{ "error": { "code": "NOT_FOUND", "message": "Cannot GET /api/v1/nope", "requestId": "…" } }
```

`requestId` matches the `x-request-id` header and the server logs. Unexpected failures never reveal
their cause; look it up in the logs.

## Input

Bodies and queries are checked by strict schemas from `@tastora/schemas`: an unexpected property is an
error. Rate limit for each endpoint: 120 requests a minute per client address, counted in Redis for all
API processes. It is 600 for browsing and for what pages ask again and again, such as orders and
notifications, and 20 for signing in. `/health` and `/health/ready` have none.

## Socket.IO

Same host, default path. The origin is checked on every connection, WebSocket included.

| Event                                                                                              | Goes to                               | Payload                 |
| -------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------- |
| `system.ready`                                                                                     | Everyone, on connection               | `{ serverTime }`        |
| `order.created`, `order.accepted`, `order.preparing`, `order.ready`, `order.picked_up`, and others | Those who take part in the order      | `{ id, orderId, at }`   |
| `delivery.offered`                                                                                 | The partner who is asked              | `{ id, orderId, at }`   |
| `delivery.assigned`                                                                                | Those who take part in the order      | `{ id, orderId, at }`   |
| `delivery.released`                                                                                | The same, and the partner who lost it | `{ id, orderId, at }`   |
| `notification.created`                                                                             | Whoever the news is for               | `{ id, orderId, at }`   |
| `delivery.location`                                                                                | The customer whose food is on its way | `{ orderId, location }` |

All names are in `packages/types/src/realtime.ts`. Send these to hear more than `system.ready`:

| Message       | Body                       | Starts                                                   |
| ------------- | -------------------------- | -------------------------------------------------------- |
| `live.start`  | `{ accessToken }`          | Every event for this person in the app they signed in to |
| `order.track` | `{ orderId, accessToken }` | Locations for one order. Only for its customer           |

Each answers `{ ok }` and lasts five minutes: send it again before then, with a current token. Events say
only that something changed, so ask for the current state when one arrives, and after every new
connection. The same event can arrive twice, with the same `id`.
