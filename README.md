# Tastora

A multi-vendor food ordering and delivery marketplace for India. Discover. Order. Enjoy.

**Status: Phase 1 of 12 (foundation).** The four web apps, API, worker and local infrastructure run
and talk to each other. There are no accounts, restaurants or orders yet.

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
pnpm services:up   # PostgreSQL and Redis in Podman
pnpm turbo run build --filter=@tastora/config
pnpm db:migrate
pnpm db:seed
pnpm dev           # every app, the API and the worker, with reload
```

Start one app with `pnpm turbo run dev --filter=customer-web`. The API documentation is at
<http://localhost:3001/api/docs>.

To run the whole backend in containers instead, use `pnpm stack:up` (Nginx listens on 8080), then
start the web apps.

## Check your work

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm test:integration   # needs PostgreSQL and Redis
pnpm test:e2e           # needs everything running
```

## Documentation

- [Architecture and decisions](docs/architecture/README.md)
- [API conventions](docs/api/README.md)
- [Database](docs/database/README.md)
- [Containers and deployment](docs/deployment/README.md)
- [Testing](docs/testing/README.md)

## License

[MIT](LICENSE)
