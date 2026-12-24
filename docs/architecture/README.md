# Architecture

A modular monolith: one NestJS API and one worker, shared by four Next.js apps.

```mermaid
flowchart LR
  web[Four Next.js apps] -- REST and Socket.IO --> nginx[Nginx] --> api[NestJS API]
  api --> pg[(PostgreSQL)]
  api --> redis[(Redis)]
  worker[BullMQ worker] <--> redis
```

## Packages

| Package                                       | Holds                                                         |
| --------------------------------------------- | ------------------------------------------------------------- |
| `@tastora/types`                              | Contracts shared by server and browser, with no runtime needs |
| `@tastora/schemas`                            | Zod schemas that check those contracts at the boundary        |
| `@tastora/config`                             | Environment validation, root `.env` loading, Next.js config   |
| `@tastora/api-client`                         | Typed fetch client; React hooks under `/react`                |
| `@tastora/ui`                                 | Design tokens and components, following shadcn/ui conventions |
| `@tastora/fake-razorpay`                      | A stand-in for Razorpay, for local work and tests only        |
| `@tastora/eslint-config`, `@tastora/tsconfig` | Shared tooling                                                |

API modules live in `apps/api/src/<module>`. A module's folder is created with its first feature, so
an empty folder never suggests something exists.

## Decisions

**NestJS 11, not 12.** Nest 12 ships only as ES modules, which Jest supports only experimentally.
Nest 11 is CommonJS. Move when Jest's support settles.

**TypeScript 6.0, not 7.** `ts-jest` and `typescript-eslint` do not support 7 yet.

**Prisma 7.10, CLI and client pinned together.** The Prisma 8 CLI has no matching stable client.

**The API starts even if PostgreSQL or Redis is down.** It reports the outage through its health
endpoints and recovers by itself.

**The worker's heartbeat goes through the queue.** The job runs every 10 seconds and writes a Redis
key that lives for 30. A timer would show a live process; this shows that jobs are being processed.

**Zustand is not installed.** The cart lives on the server, so that it follows the customer between
devices and its prices are always current. TanStack Query covers that. Add Zustand if an app ever has
real state of its own.

**Zod checks requests, not class-validator.** The forms and the API apply the same schemas from
`@tastora/schemas`, and the OpenAPI documents are generated from them.

## Accounts and access

- **Closed by default.** Every endpoint needs a signed-in user unless marked `@Public()`. Use
  `@RequirePermission()` for anything more. Permissions are listed in `packages/types/src/auth.ts`.
- **Administrators decide what the three staff roles can do**: support agent, operations manager and
  finance manager. It is read from the database on every request, so a change applies at once. The other
  roles are fixed. Giving roles and changing permissions stay with administrators, because either could
  be used to obtain everything else.
- **Suspending** an account ends its sessions. Only an administrator can suspend staff, and nobody can suspend an
  administrator.
- **Roles are given, never taken.** Registration always creates a `customer`, whichever app it is
  done in. An administrator grants other roles, and nobody can change their own. Onboarding
  grants only the partner role and the delivery role.
- **A session belongs to one app.** Only that app's roles count in it. An administrator's session in
  the customer app has no administrator rights.
- **Access tokens** are JWTs that last 15 minutes and are kept in memory. The API also reads the
  session on every request, so signing out, suspension and role changes work at once. The cost is
  one indexed query per request.
- **Refresh tokens** are random, stored only as hashes, and sent in an `HttpOnly`, `SameSite=Strict`
  cookie. Each works once. Replaying an old one ends the session, except within 30 seconds, which
  covers a lost response or a second tab. Sessions end after 30 days unused, or 12 hours for admin.
- **CSRF** is blocked by the mandatory `x-tastora-app` header, which other sites cannot send.
- **Passwords** use Argon2id with OWASP's settings. **Codes** are stored as keyed hashes, last five
  minutes, and stop working after five wrong guesses.
- Pages are guarded in the browser with `<RequireAuth>`. That is for convenience; the API protects
  the data.

## Restaurants

- **One restaurant per account**, with any number of branches. Registering makes the person a
  `restaurant_owner`, which only ever covers their own restaurant.
- **Owner endpoints never take a restaurant id.** They start from the signed-in person's restaurant
  and look everything else up inside it. Someone else's data reads as not found.
- **The menu belongs to the restaurant.** Each branch can mark items as sold out.
- **Status:** `draft` or `rejected` → `in_review` → `approved` or `rejected`; `approved` ↔ `suspended`.
  Approval needs every document verified and every setup step still complete.
- **What was reviewed is locked** once submitted: name, FSSAI number, GSTIN and documents. The menu,
  branches, description, cuisines and cover stay editable.
- **One rule decides what is public**: `discoverable` in `restaurants/public.service.ts`. Every public
  query must include it.
- **Money** is whole paise. **Hours** are minutes after midnight in India time, and may run past
  midnight. A holiday cancels what opens on that date.
- Branches, categories and items are hidden rather than deleted, because orders will refer to them.

## Discovery

- **A restaurant is shown as one branch**: one that delivers to the customer, then one that is open,
  then the nearest. A branch delivers inside its own radius, measured in a straight line.
- **Filtering, sorting and paging happen in SQL**, in `discovery/service-area.ts`. Whether a branch is
  open is worked out there too, and a test compares it with the shared `isOpenAt`.
- **Search** looks for the exact words first. Only when nothing matches does it accept similar
  spellings, using PostgreSQL's `pg_trgm`.
- **The customer's location is private.** The browser rounds it to about 100 m and keeps it in local
  storage. The API does not store it, and leaves it out of its logs. Nginx logs no query strings.
- **Filters live in the page address**, so a reload, Back and a shared link keep them.
- **Reviews:** one per customer and restaurant, only after an order from there was delivered, and never
  for your own restaurant. Only the first name is shown.

## Cart and checkout

- **One place works out prices**: `ordering/pricing.ts`, a pure function over whole paise. Quotes and
  orders both use it. The browser's sums are only previews.
- **The cart stores choices, not prices.** Reading it prices them from the current menu, and marks what
  is sold out or whose options have changed.
- **One branch per cart.** Food from elsewhere is refused until the customer agrees to start again.
- **The bill:** food, less any coupon, plus packaging (set by each branch), delivery (a base fee, then an
  amount for each further kilometre started), the platform fee, and tax. Food tax applies to discounted
  food and packaging; service tax applies to delivery and the platform fee. Each is rounded once.
- **Fees and tax rates are settings, not advice.** Administrators change them under Charges. The values
  in the migration are only starting points. Have a tax professional confirm both the rates and what
  they apply to before launch.
- **Checkout is one transaction.** It locks the cart, looks for an order with the same idempotency key,
  locks the coupon, prices everything again, and refuses if the total is not the one the customer saw.
  Then it copies names, prices, rates and the address into the order and empties the cart. A database
  constraint also checks that the parts add up to the total.
- **Orders are snapshots.** They never read the menu, the address book or the settings again.
- **Coupon terms cannot be changed**, only switched on and off. A use counts from checkout, and is
  given back when the order is not paid, turned down or cancelled.

## Orders

```mermaid
stateDiagram-v2
  [*] --> awaiting_payment
  awaiting_payment --> placed: paid, or cash chosen
  awaiting_payment --> payment_failed: not paid in time
  awaiting_payment --> cancelled: customer
  placed --> accepted: restaurant
  placed --> rejected: restaurant, or no answer
  placed --> cancelled: customer
  accepted --> preparing: restaurant
  accepted --> cancelled: customer or restaurant
  preparing --> ready: restaurant
  preparing --> cancelled: restaurant
  ready --> picked_up: delivery partner
  ready --> cancelled: restaurant
  picked_up --> delivered: delivery partner
  picked_up --> undelivered: delivery partner
```

- **One service changes statuses**, `ordering/order-status.service.ts`, by the table in
  `ordering/order-moves.ts`. It locks the order, refuses any move that is not in the table, and in the
  same transaction writes the history, the notifications and the refunds. Checkout, payments, jobs, the
  customer, the restaurant and the delivery partner all go through it.
- **When two people act at once**, the lock lets one go first and the other is judged by the new status.
- **Stopping an order returns the money.** What was paid online and not refunded yet becomes a refund.
  It is sent after the transaction, and again by the payment jobs if that fails.
- **A restaurant has ten minutes to answer.** Then a job turns the order down.
- **The database refuses changes** to an order's contents and total, its dishes, and its history.
- **The kitchen sees** the dishes and the customer's first name. It never gets the phone number, the
  address, the delivery instructions or the payment.
- **Order numbers** have eight digits and are not in sequence, so they do not show how many orders there
  are. They are for people: access always checks who owns the order.
- **Pages ask again** every 10 seconds for orders and every 30 for notifications, until Phase 10 sends
  changes by itself.

## Delivery

- **Finding a partner is separate from the order's status.** The specification has a status
  `DELIVERY_ASSIGNED` after ready. Partners are asked while the food still cooks, so an assignment is a
  row of its own in `delivery_assignments`, and `picked_up` covers `OUT_FOR_DELIVERY`.
- **One partner is asked at a time**, the nearest free one within 8 km whose location is under three
  minutes old. They have 45 seconds. After no answer or a refusal the next is asked, and the same
  person again only after ten minutes. Three missed offers in a row put a partner offline.
- **Asking starts** when the order is ready, or 15 minutes before it should be. A job looks every 10
  seconds.
- **An order cannot have two partners**, nor a partner two orders. Rows are locked, and two partial unique
  indexes refuse it in the database.
- **An accepted job goes to someone else** when the partner gives it up, reports no location for ten
  minutes, or has not collected a ready order after 45. Once collected, it stays with them.
- **Proof of delivery** is a four-digit code that only the customer sees, and only while the food is on
  its way. After five wrong tries the partner has to wait 15 minutes.
- **When nobody takes the food**, the partner must be within 500 m of the address to say so, and is paid.
  For any other reason they can say so anywhere, unpaid. The order becomes `undelivered`; what was paid
  online is not refunded by itself, because the food was made. Staff decide.
- **Pay** is worked out when the job is offered, from the settings under Charges, and does not change
  after. Cash on delivery is marked paid on completion, and the partner's record keeps the amount.
- **Who sees what:**

| Who        | Before accepting          | Until collected              | On the way                    | Afterwards             |
| ---------- | ------------------------- | ---------------------------- | ----------------------------- | ---------------------- |
| Partner    | Restaurant, customer area | Also name, address and notes | Also the phone number         | None of it             |
| Customer   | Nothing                   | First name and vehicle       | Also phone, location and code | First name and vehicle |
| Restaurant | Nothing                   | First name and number plate  | The same                      | The same               |

The restaurant never sees a location.

- **Locations are short-lived.** The trail is kept only between collecting and handing over, and deleted
  after seven days. The latest position is cleared when a partner without a job goes offline. Requests
  that carry one are not logged with it.

## Payments

- **Card details never reach Tastora.** They are typed into Razorpay's own window. Tastora stores
  Razorpay's references, the method (such as `upi`), amounts and failure reasons. To prefill the
  window, the customer's name, email and phone number are given to Razorpay.
- **An order is paid when Razorpay says so, not the browser.** The browser's result must carry a valid
  signature, and the API then reads the payment from Razorpay itself.
- **All news goes through one place**, `payments/ledger.service.ts`, whether it comes from the browser, a
  webhook, a job or reconciliation. It locks the order and only moves a payment forward, so repeated or
  out-of-order news changes nothing. Unique references, webhook event ids and an index that allows one
  paid payment for each order back this up in the database.
- **Customers have 30 minutes to pay.** Five minutes later the order becomes `payment_failed`, but only
  after Razorpay has been asked about it. Money that still arrives for an order that no longer needs
  it, such as a second or late payment, is refunded automatically.
- **A refund is saved before it is sent**, and its id is Razorpay's idempotency key. If Razorpay cannot
  be reached it stays `pending` and is sent again; the money cannot go back twice. A refund does not
  change the order's status. Cash is not refunded through Tastora.
- **Cash on delivery** has three settings: on or off, the largest order, and how many orders a customer
  must have paid online first.
- **Jobs run inside the API**, every minute under a Redis lock, because the worker has no database
  access. Finding delivery partners runs every ten seconds in the same way. The others turn down unanswered orders, settle unpaid ones, send waiting refunds, check slow ones, and after 3 am Indian time
  compare the day before with Razorpay.
- **Reconciliation** adds news that got lost, and reports different amounts, payments Razorpay does not
  list, and money Razorpay received for something else. It compares payments and refunds, not the
  settlements Razorpay pays into the bank account.

## Files

The bucket is private. A browser asks the API for a signed link and uploads straight to `pending/`;
the storage enforces the size and type that were signed. When the file is used, the API checks what
it really contains:

- Pictures are decoded and written again as WebP, at most 1600 pixels wide. This removes location
  data. `GET /images/:id` serves them, with no expiry, because a new picture gets a new id.
- Documents must start with the right signature for their type. They are not scanned for viruses.
  Only administrators can open them, as downloads through a link that lasts a minute, and each
  opening is recorded.

Unused uploads expire after a day.

## Running Tastora

**Commission.** The usual rate is under Commission rates, and a restaurant can have its own. The rate is
copied into the order at checkout. When the order is delivered, a `commissions` row records the food, the
commission and what the restaurant earns. The database refuses to change it.

- Commission is on the food before any coupon, because Tastora pays for coupons.
- Packaging goes to the restaurant in full.
- Tastora keeps the food tax and service tax it collected, to pay on. Have a tax professional confirm
  this, and whether commission needs GST of its own. Tastora does not add any.

**Settlements.** Staff choose a last day, which must be over, and get one settlement for each restaurant
that is owed something. An order goes in once it is delivered, its payment has arrived, and no question
about it is open. A unique index allows each order into one settlement only. Someone then pays by bank and
records the reference. Tastora does not move the money itself. A settlement that was not paid can be given
up, and its orders go into the next one.

**Corrections** are adjustments with a note, up or down, never edits. They go into the next settlement.

**Delivery partners** owe the cash they collected and are owed their pay. The balance is worked out from
finished deliveries and recorded transfers, never stored.

**The money report** adds up orders by the moment they ended, which happens once, so each rupee belongs to
one day. It shows where customers' money went and, separately, how Tastora's part comes about. The two
must agree. Five checks compare records that are kept apart:

| Check                | Compares                                                         |
| -------------------- | ---------------------------------------------------------------- |
| Bills paid           | Totals of delivered orders with the payments for them            |
| Stopped and refunded | Money taken for orders that stopped with their refunds           |
| Cash collected       | Cash payments with what partners say they took                   |
| Commission recorded  | Commission worked out again from the orders with the rows made   |
| Settlements add up   | What settlements say with the orders and adjustments inside them |

A check that differs usually means a refund is still on its way. Look under Payments, Refunds.

**Stepping into an order.** Staff can cancel before it leaves the restaurant, take it from a partner who
does not collect it, and finish one whose partner went silent. They go through the same status service as
everyone else, and give a reason.

**Support.** Customers, owners and delivery partners ask from their own app and see only their own
questions. Whoever answers first takes the question. Notes between staff are never sent to the person who
asked. Writing again opens a resolved question.

**The audit log** records every change that staff make, in the same transaction as the change, with who,
when and why. Downloads and opened documents are recorded too. The database refuses to change or remove
entries.

**Downloads** are CSV files without phone numbers or addresses, at most 50,000 rows. Text that a
spreadsheet would run as a formula is made harmless.

**Hidden reviews** no longer count in a restaurant's rating. Their author sees that they are hidden.

## Known limits

- Settlement money and transfers to partners are recorded here, but sent through your bank.
- Restaurants give no bank details in the portal yet. Keep them elsewhere until payouts are built.
- There are no tax invoices or TDS and TCS statements. Ask your accountant what you must issue.
- Reports read the live tables. With millions of orders they will need summaries of their own.
- Support cannot receive pictures, and news of an answer appears only inside the app until Phase 10.
- Orders delivered before Phase 9 got their commission at 20%, the starting rate, when it was installed.

- Areas are placed by PIN code and are approximate, a few by several kilometres. The browser's own
  location is more exact. An address is accepted within 40 km of its PIN code's known positions, and
  the delivery fee depends on that position.
- Delivery distance is a straight line, not the road. Pay, fees and tracking all use it.
- A web page reports its location only while it is open. The delivery portal keeps the screen on; a
  partner who switches to another app may go silent until they return.
- An order stays `ready` while no partner is near. The restaurant can cancel it.
- An order handed over before Phase 8 stays `picked_up`, because no partner was recorded for it.
- A partner is not paid when the restaurant cancels after they accepted.
- Approved partners cannot replace a document or change vehicle.
- The restaurant has to keep the portal open to notice an order. Sound, email, text messages and push
  are Phase 10.
- Orders that were `placed` before Phase 7 are turned down and refunded within a minute of the upgrade,
  because no restaurant ever saw them.
- Ordering needs a verified phone number, so an SMS provider is required before launch.

- The `restaurant_staff` role exists but opens nothing yet. Only owners can use the portal.
- Reviewed details cannot be changed after approval, even by support. An expired licence needs a way
  to be replaced before launch.

- There is no email provider, so email addresses are not verified and a forgotten password cannot be
  reset. People with a linked phone can still sign in with a code.

- The general request limit is counted in each API process. Move it to Redis before running more than
  one. Sign-in and code limits are already in Redis.
- Socket.IO has no Redis adapter yet, for the same reason. It is planned for Phase 10.
- Socket.IO connections are anonymous until `order.track` proves an order is yours. Other news, such as
  new offers and status changes, is still fetched every few seconds until Phase 10.
