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

**Zustand is not installed yet.** TanStack Query covers server data. Zustand arrives with the first
real client state, the cart, in Phase 5.

## Known limits

- Rate limits are counted in each API process. Move them to Redis before running more than one.
- Socket.IO has no Redis adapter yet, for the same reason. It is planned for Phase 10.
- Socket.IO connections are anonymous until Phase 2, so they must not carry personal data.
