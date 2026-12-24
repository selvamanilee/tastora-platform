# Containers and deployment

Production deployment is Phase 12. This covers what exists now.

## Podman Compose

```bash
podman compose -f infrastructure/podman/compose.yaml up -d --build
```

Services: `postgres`, `redis`, `api`, `worker`, `nginx` on 8080, and `migrate`, which applies
migrations and reference data and then exits. All ports are published on localhost only.

Use `podman-compose` 1.6 or later. Ubuntu 24.04 packages 1.0.6, which is too old to wait for health
checks; install a current one with `pipx install podman-compose`. If Podman picks another provider,
set `PODMAN_COMPOSE_PROVIDER` to its path.

Health checks are run by systemd timers. On a host without systemd, services stay in `starting` and
Compose waits forever.

Compose uses the defaults in `compose.yaml`. The `pnpm services:up` and `stack:up` scripts also pass
the root `.env`. The default database password is for local use only.

## Web apps on Vercel

Create one project per app with its folder as the root directory, and set `NEXT_PUBLIC_API_URL`. The
build stops if it is missing. Add each app's origin to the API's `CORS_ORIGINS`.
