# Tastora

A multi-vendor food ordering and delivery marketplace for India. Discover. Order. Enjoy.

**Status: Phase 12 of 12 (production deployment). Everything is built and rehearsed, but nothing is live yet:
see the [test report](docs/testing/report.md).** Customers find restaurants that deliver to them, fill a cart, use
coupons, and pay online through Razorpay or in cash on delivery. Owners manage their restaurant and
menu; administrators approve restaurants, make coupons, set fees and tax rates, refund payments and
compare each day with Razorpay's records. Restaurants accept orders and cook them from a kitchen board,
and customers follow, cancel and repeat their orders. Delivery partners apply, go online, and take orders
near them to the door, where the customer's code proves the handover. Staff search and step into orders,
answer questions, settle with restaurants and delivery partners, and read reports, each role within the
permissions an administrator gives it. Changes reach every open page at once, and people who are not
looking get news by push message, email or text, as they choose.

| App                   | Port | What it is                      |
| --------------------- | ---- | ------------------------------- |
| `apps/customer-web`   | 3000 | Customer app (Next.js)          |
| `apps/api`            | 3001 | REST API and Socket.IO (NestJS) |
| `apps/restaurant-web` | 3002 | Partner portal (Next.js)        |
| `apps/delivery-web`   | 3003 | Delivery portal (Next.js)       |
| `apps/admin-web`      | 3004 | Admin portal (Next.js)          |
| `apps/worker`         | none | Background jobs (BullMQ)        |

## Run it locally

You need Node 22.12 or later, pnpm 10 (`corepack enable`), and Podman with a Compose provider.

```bash
cp .env.example .env
pnpm install
pnpm services:up   # PostgreSQL, Redis and file storage in Podman
pnpm turbo run build --filter=@tastora/config
pnpm db:migrate
pnpm db:seed
pnpm storage:setup # creates the storage bucket
pnpm dev           # every app, the API and the worker, with reload
```

After pulling a new version, repeat `pnpm install`, the build, `pnpm db:migrate` and `pnpm db:seed`.
The seed also loads the areas and PIN codes that customers search.

### Make yourself an administrator

Register in the customer app, then:

```bash
pnpm --filter api admin:grant you@example.com
```

Sign in at <http://localhost:3004>. There, Users gives colleagues a staff role, and Permissions decides
what each role can do. Phone sign-in works locally too: codes appear in the API's log.

### Deliver locally

Sign up at <http://localhost:3003>, send an application, and approve it in the admin portal. Then go
online there within 8 km of the restaurant. A browser's developer tools can pretend to be anywhere
(in Chrome: More tools, Sensors).

### Messages locally

Emails and texts are written to the log of the API (codes) and the worker (news) instead of being sent. To
get push messages in your own browser, run this, add the three lines to `.env`, and restart:

```bash
pnpm push:keys
```

Then switch them on under Your account. This one does go through your browser maker's push service.

### Pay locally

Cash on delivery works at once. To pay online without a Razorpay account, remove the `#` from the four
fake `RAZORPAY_` values in `.env`, restart the API, and run the stand-in beside it:

```bash
pnpm payments:fake
```

Its window has buttons to pay, to fail and to close. To use Razorpay's own test mode instead, see
[Payments in production](docs/deployment/README.md#payments).

Start one app with `pnpm turbo run dev --filter=customer-web`. The API documentation is at
<http://localhost:3001/api/docs>.

To run the whole backend in containers instead, use `pnpm stack:up` (Nginx listens on 8080), then
start the web apps.

## Check your work

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm test:integration   # needs PostgreSQL, Redis and storage
pnpm test:e2e           # needs everything running, and pnpm payments:fake
```

## Documentation

- [Architecture and decisions](docs/architecture/README.md)
- [API conventions](docs/api/README.md)
- [Database](docs/database/README.md)
- [Deployment](docs/deployment/README.md)
- [When something goes wrong](docs/deployment/recovery.md): going back, backups, alerts
- [Testing](docs/testing/README.md)

## License

[MIT](LICENSE)
