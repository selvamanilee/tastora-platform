# Testing

| Command                 | Covers                               | Needs                                                       |
| ----------------------- | ------------------------------------ | ----------------------------------------------------------- |
| `pnpm test`             | Logic in isolation                   | Nothing                                                     |
| `pnpm test:integration` | API and worker against real services | PostgreSQL and Redis; `TEST_DATABASE_URL`, `TEST_REDIS_URL` |
| `pnpm test:e2e`         | Browser journeys, desktop and mobile | API, worker and all four web apps running, with seeded data |

The e2e tests also need `SMS_PROVIDER=console`, `DATABASE_URL` and `REDIS_URL`. They leave test accounts
behind, so run them against a development database only.

Integration tests **delete data** in the services that the `TEST_` variables name. They never read
`DATABASE_URL`. Compose creates `tastora_test` the first time the database volume is created; for an
older volume, create it yourself.

Install a browser once for the e2e tests:

```bash
pnpm --filter e2e exec playwright install chromium
```
