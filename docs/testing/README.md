# Testing

| Command                 | Covers                               | Needs                                                                                       |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `pnpm test`             | Logic in isolation                   | Nothing                                                                                     |
| `pnpm test:integration` | API and worker against real services | PostgreSQL, Redis and storage; `TEST_DATABASE_URL`, `TEST_REDIS_URL`, `TEST_STORAGE_BUCKET` |
| `pnpm test:e2e`         | Browser journeys, desktop and mobile | API, worker and all four web apps running, with seeded data                                 |

The e2e tests also need `SMS_PROVIDER=console`, `DATABASE_URL` and `REDIS_URL`. They leave test
accounts, restaurants and hidden cuisines behind, so run them against a development database only.

Integration tests **delete data** in the services that the `TEST_` variables name. They never read
`DATABASE_URL`. Compose creates `tastora_test` the first time the database volume is created; for an
older volume, create it yourself.

Install a browser once for the e2e tests:

```bash
pnpm --filter e2e exec playwright install chromium
```

Customer tests write approved restaurants straight to `DATABASE_URL`, each at its own spot in the
Arabian Sea, so that they do not see each other's.

Checkout tests use Androth, an island with a PIN code of its own, because an address needs a real one.
The administrator's test saves the charges unchanged, since every test shares them.
