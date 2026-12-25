# Testing

The latest results are in the [test report](report.md).

| Command                 | Covers                               | Needs                                                                                       |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `pnpm test`             | Logic in isolation                   | Nothing                                                                                     |
| `pnpm test:integration` | API and worker against real services | PostgreSQL, Redis and storage; `TEST_DATABASE_URL`, `TEST_REDIS_URL`, `TEST_STORAGE_BUCKET` |
| `pnpm test:e2e`         | Browser journeys, desktop and mobile | API, worker and all four web apps running, with seeded data                                 |
| `pnpm test:smoke`       | A live deployment, from outside      | `SMOKE_API_URL` and the four `SMOKE_…_URL`. Changes nothing, so it may run on production    |

[CI](../../.github/workflows/ci.yml) runs all but the last on every push. It also rehearses production with
[run.sh](../../infrastructure/production/test/run.sh): deployment, backup, the loss of everything, restore, a
version that does not start, and going back. It needs root and deletes Tastora's data on the machine it runs
on, so it refuses to start where there is any.

`security.test.ts` finds every endpoint in the API's own description, so a new one is covered without
adding it. If it needs no login, add it to the list there. `database.test.ts` fails when the migrations and
the schema differ. `journey.spec.ts` takes one order through all four apps, and `accessibility.spec.ts`
visits every page. Add new pages to its lists.

The e2e tests also need the fake Razorpay (`pnpm payments:fake`), `SMS_PROVIDER=console`, `EMAIL_PROVIDER=console`, the `WEB_PUSH_` keys, `DATABASE_URL` and `REDIS_URL`. They leave test
accounts, restaurants and hidden cuisines behind, so run them against a development database only.

Integration tests **delete data** in the services that the `TEST_` variables name. They never read
`DATABASE_URL`. Compose creates `tastora_test` the first time the database volume is created; for an
older volume, create it yourself. The worker's tests make a second one beside it, ending in `_worker`.

Install a browser once for the e2e tests:

```bash
pnpm --filter e2e exec playwright install chromium
```

Customer tests write approved restaurants straight to `DATABASE_URL`, each at its own spot in the
Arabian Sea, so that they do not see each other's.

Checkout tests use Androth, an island with a PIN code of its own, because an address needs a real one.
The delivery test uses Agathi on desktop and Chetlat on mobile, so that partners are not offered each
other's orders. Do not run the same project twice at once.
The settlement test writes a delivered order from two days ago to the database, because today's cannot be
settled yet. The permissions test changes the finance role for a moment and puts it back.
The administrator's test saves the charges unchanged, since every test shares them.

The push test plays the part of the browser maker's push service, which a test cannot reach, and hands the
message to the real service worker. Emails, texts and push are tested against local servers that behave
like the real ones. Before launch, send one of each through your real providers.

Payment tests use `@tastora/fake-razorpay`, which speaks as much of Razorpay's API as Tastora uses: signed
results and webhooks, refunds, outages and lost answers. It is written from Razorpay's published
behaviour, so it cannot show where the real service differs. To check the real one, put
test mode keys in `.env`, comment out `RAZORPAY_FAKE_URL`, and run `pnpm test:sandbox`. It makes an order,
reads payments and refunds, and checks refusals. Then pay, fail and refund once in the app, which
needs a person at Razorpay's window. The background jobs do not run by themselves when `NODE_ENV` is `test`; tests
call them.

## Load test

It fills a database of its own (about 700 MB, one minute) and then plays 100 people for 40 seconds. It
fails when a request fails or an ordinary read has a p95 of more than 500 ms. Build the API first, and stop
everything else on the machine.

```bash
createdb -h localhost -U tastora tastora_load
```

```bash
LOAD_DATABASE_URL=postgresql://tastora:tastora_local@localhost:5432/tastora_load pnpm --filter api load:data
```

Start a second API on that database and leave it running:

```bash
DATABASE_URL=postgresql://tastora:tastora_local@localhost:5432/tastora_load REDIS_URL=redis://localhost:6379/5 API_PORT=3101 LOG_LEVEL=warn pnpm --filter api start
```

```bash
pnpm --filter api load:run
```

`LOAD_API_URL`, `LOAD_SECONDS` and `LOAD_PAUSE_MS` change where, how long and how fast. The people sign in
with accounts that only the load database has. Each sends an address of its own, which the API believes only
from its own machine, so run it there. Never point it at a real database: it places orders.
