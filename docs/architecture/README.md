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
- **Roles are given, never taken.** Registration always creates a `customer`, whichever app it is
  done in. An administrator grants other roles, and nobody can change their own. Onboarding will
  grant the partner and delivery roles in Phases 3 and 8.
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
- **Reviews:** one per customer and restaurant, only with a verified phone number, and never for your
  own restaurant. Only the first name is shown.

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
- **Coupon terms cannot be changed**, only switched on and off. A use counts once its order is placed. If
  the order is still unpaid after 30 minutes, the use is given back.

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

## Known limits

- Reviews do not need an order, because orders do not exist yet. Require a delivered order from
  Phase 7. Until the admin portal can hide reviews (Phase 9), only their authors can remove them.
- Areas are placed by PIN code and are approximate, a few by several kilometres. The browser's own
  location is more exact. An address is accepted within 40 km of its PIN code's known positions, and
  the delivery fee depends on that position.
- Delivery distance is a straight line, not the road.
- An order stops at `awaiting_payment`. Payment is Phase 6. The list of past orders, order numbers and
  the restaurant's side are Phase 7. Phase 6 must decide what happens when a payment arrives for an
  order whose coupon use was already given back.
- Ordering needs a verified phone number, so an SMS provider is required before launch.

- The `restaurant_staff` role exists but opens nothing yet. Only owners can use the portal.
- Reviewed details cannot be changed after approval, even by support. An expired licence needs a way
  to be replaced before launch.

- There is no email provider, so email addresses are not verified and a forgotten password cannot be
  reset. People with a linked phone can still sign in with a code.

- The general request limit is counted in each API process. Move it to Redis before running more than
  one. Sign-in and code limits are already in Redis.
- Socket.IO has no Redis adapter yet, for the same reason. It is planned for Phase 10.
- Socket.IO connections are still anonymous, so they must not carry personal data. Signed-in
  connections arrive with order updates.
