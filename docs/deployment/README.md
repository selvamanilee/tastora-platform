# Deployment

The four web apps run on Vercel. One Linux server runs the rest in Podman: Nginx, the API, the worker,
Redis, monitoring and backups. See also [when something goes wrong](recovery.md), which covers going back
to an earlier version, restoring backups and what to do for each alert.

```mermaid
flowchart LR
  people([People]) --> vercel[Four apps on Vercel]
  people -->|HTTPS and WebSocket| nginx
  razorpay([Razorpay]) -->|webhooks| nginx
  subgraph server[Server, Podman]
    nginx --> api
    api --> redis
    worker --> redis
    prometheus -.-> api & worker
    prometheus --> alertmanager
    backup
  end
  api & worker --> db[(PostgreSQL)]
  api --> files[(Storage)]
  backup --> vault[(Backup bucket)]
  alertmanager --> you([You])
```

## What you need

- **A domain.** The API and the four apps must share it, such as `api.example.com` and
  `partner.example.com`. The cookie that keeps people signed in is `SameSite=Strict`, so sign-in does not
  last on `*.vercel.app` addresses.
- **A server** near your customers, with a systemd Linux, 2 processors, 4 GB of memory and 40 GB of disk to
  begin with, and a public address. Only ports 22, 80 and 443 may be open.
- **PostgreSQL 17.** Best a managed one in the same region, with point-in-time recovery. A container on the
  server also works, but then the server and the database can be lost together, and you lose what
  happened since the last backup.
- **Two private buckets**, S3-compatible: one for files, one for backups. Keep the second at another
  company or account.
- **Accounts** at Vercel, an SMTP service, Twilio and Razorpay.

## Set up the server

Run as root. Rootful Podman is on purpose: without it every visitor reaches the API from the same address,
and the limits on requests would apply to all of them together. The API and the worker run as an
ordinary user inside their containers.

```bash
apt-get install -y podman pipx rsync curl
```

Ubuntu 24.04 packages podman-compose 1.0.6, which is too old:

```bash
PIPX_HOME=/opt/pipx PIPX_BIN_DIR=/usr/local/bin pipx install podman-compose==1.6.0
```

Without this, nothing starts after a reboot:

```bash
systemctl enable --now podman-restart
```

Copy the folder [`infrastructure/production`](../../infrastructure/production) to `/opt/tastora`. There, copy
`env.example` to `.env`, fill it in, and protect it:

```bash
chmod 600 /opt/tastora/.env
```

`.env` is the only place on the server with secrets. Keep a copy in a password manager. Most of all keep
`BACKUP_PASSWORD`: no backup opens without it.

Point `API_DOMAIN` at the server in DNS. Then check, and get the TLS certificate:

```bash
/opt/tastora/tastora check
```

```bash
/opt/tastora/tastora certificate
```

Certbot renews it from then on. Nginx looks for a new one every few hours.

Create the backup bucket yourself. The files bucket is made on the first deployment, or if its key may not
do that, create it private with versioning off, and allow the four apps to `PUT` to it (CORS).

## Set up Vercel

Create four projects from this repository, with these root directories: `apps/customer-web`,
`apps/restaurant-web`, `apps/delivery-web` and `apps/admin-web`. Allow files outside the root directory.
`vercel.json` in each holds the rest. In each project:

- Set `NEXT_PUBLIC_API_URL` to `https://<API_DOMAIN>` for production. The build stops without it.
- Add the app's domain, and point it at Vercel in DNS.
- For error tracking, set `NEXT_PUBLIC_SENTRY_DSN`. It is public by nature.

Vercel does not deploy by itself on a push. GitHub does, after the API, so that an app never asks for
something that the API does not have yet.

## Set up GitHub

In Settings, Environments, create `production`, and add yourself as a required reviewer if you want to
approve each deployment. Then, in Settings, Secrets and variables, Actions:

| Secret              | What it is                                                               |
| ------------------- | ------------------------------------------------------------------------ |
| `SERVER_SSH_KEY`    | The private half of a key made for this only                             |
| `SERVER_KNOWN_HOST` | What `ssh-keyscan <server>` prints. Compare it with the server's own key |
| `VERCEL_TOKEN`      | A token for the team that owns the four projects                         |

| Variable                                                     | What it is                                              |
| ------------------------------------------------------------ | ------------------------------------------------------- |
| `API_URL`                                                    | `https://<API_DOMAIN>`. Without it, nothing is deployed |
| `CUSTOMER_URL`, `PARTNER_URL`, `DELIVERY_URL`, `ADMIN_URL`   | The addresses of the apps                               |
| `SERVER`                                                     | `root@<server>`                                         |
| `VERCEL_ORG_ID`                                              | The id of the team                                      |
| `VERCEL_PROJECT_CUSTOMER`, `_PARTNER`, `_DELIVERY`, `_ADMIN` | The ids of the projects                                 |

## Deploy

Push to `main`. The [Deploy workflow](../../.github/workflows/deploy.yml) then:

1. Runs every check in [CI](../../.github/workflows/ci.yml): format, lint, types, unit, integration and
   browser tests, and a rehearsal of production.
2. Builds four images, named after the commit.
3. Sends the settings to the server and runs `./tastora deploy <commit>`, which backs up, applies
   migrations, starts the version and waits until it answers through Nginx. If it does not, the version
   before returns by itself.
4. Deploys the four apps.
5. Runs the [smoke tests](../../e2e/smoke/production.spec.ts) against the real addresses.

While the API restarts, it is away for about a second, and people's pages connect again by themselves. A
version that does not start is away longer: until the server gives up on it, two minutes at most.

After the first deployment, register in the customer app and make yourself an administrator:

```bash
/opt/tastora/tastora admin you@example.com
```

To run the smoke tests from your own machine, set `SMOKE_API_URL`, `SMOKE_CUSTOMER_URL`, `SMOKE_PARTNER_URL`,
`SMOKE_DELIVERY_URL` and `SMOKE_ADMIN_URL`, and run `pnpm test:smoke`. They sign nobody in and change
nothing.

## Database migrations

`./tastora deploy` applies them once, before the new version starts, right after a backup. The old version
still runs at that moment, and going back does not undo them. So **each migration must work with the
version before it**:

- Adding a table, an index or a column that is optional or has a default is safe.
- To rename or remove, take two releases. First stop using the old one in the code, and release. Then remove
  it in the next.
- To make a column required, first fill it and write it everywhere, and release. Then add the rule.
- On a large table, create an index with `CREATE INDEX CONCURRENTLY`, alone in its migration. Otherwise
  nobody can order until it is done.
- Never change a migration that was released. Write another.

If a migration fails, the deployment stops and the old version keeps running. Correct the cause, mark the
migration, and deploy again:

```bash
cd /opt/tastora && TAG=<version> ./tastora compose --profile tools run --rm migrate pnpm exec prisma migrate resolve --rolled-back <migration>
```

## Messages

`console` is refused in production.

| Variables                                                                       | Notes                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `SMS_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Needed for ordering, because orders need a verified phone. Register sender and wordings for India (DLT) |
| `EMAIL_PROVIDER=smtp`, `SMTP_URL`, `EMAIL_FROM`                                 | Any SMTP service. Set up SPF, DKIM and DMARC for the domain, or emails land in spam                     |
| `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_CONTACT`               | From `pnpm push:keys`. Keep them: with new keys, everybody's browser has to sign up again               |
| `CUSTOMER_APP_URL`, `PARTNER_APP_URL`, `DELIVERY_APP_URL`                       | For the worker. Links in emails lead there                                                              |

The worker also needs `DATABASE_URL`. It must reach the provider and the push services over HTTPS. Watch
Messages in the admin portal: it shows what failed and warns when messages wait for more than three
minutes. The logs of the worker name each message by its id, never by address.

## Payments

Without Razorpay's keys, customers can pay only in cash. To take payments online:

1. In Razorpay's dashboard, in test mode first, create an API key. Set `RAZORPAY_KEY_ID` and
   `RAZORPAY_KEY_SECRET`.
2. Add a webhook to `https://<your API>/api/v1/payments/webhook/razorpay` with a secret of your own, and
   set it as `RAZORPAY_WEBHOOK_SECRET`. Razorpay must be able to reach the address, so it cannot be
   `localhost`.
3. Choose these events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`,
   `refund.created`, `refund.processed` and `refund.failed`.

Set all three values or none. Leave `RAZORPAY_FAKE_URL` out: the API refuses to start with it in
production or beside live keys. If you add a Content-Security-Policy to the customer app, allow
`https://checkout.razorpay.com` and `https://api.razorpay.com`.

## Monitoring

Prometheus looks at the API, the worker, the server and all five public addresses. Alertmanager sends you an
email. The [alerts](../../infrastructure/production/prometheus/alerts.yml) are `urgent` when people cannot
order and `soon` otherwise. [What each one asks of you](recovery.md#alerts) is written down.

Set `WATCHDOG_URL` to a service that expects a call every five minutes, such as a check at healthchecks.io.
It is the only thing that can tell you that the whole server is gone.

Prometheus is not public. To look at it, open a tunnel and go to <http://localhost:9090>:

```bash
ssh -L 9090:localhost:9090 root@<server>
```

`/api/v1/health` says that the API runs, and which version. `/api/v1/health/ready` answers 503 when it cannot
serve people. `/api/v1/health/status` also names each service.

## Logs

Every service writes JSON to its own output, which Podman hands to the journal:

```bash
/opt/tastora/tastora logs api
```

```bash
journalctl CONTAINER_NAME=tastora_api_1 --since "1 hour ago" --output cat
```

Every answer of the API has an `x-request-id` header, which is `requestId` in its log. Tokens, passwords,
codes, phone numbers and addresses are left out.

## Error tracking and traces

Set `SENTRY_DSN` on the server and `NEXT_PUBLIC_SENTRY_DSN` at Vercel, from Sentry or a GlitchTip of your
own. Emails, phone numbers, positions, bodies and queries of requests are removed before a report leaves.
`SENTRY_TRACES_SAMPLE_RATE` is the share of requests that are traced through the API and its database.

## Test site on Vercel

A site to try things on, without a server or a domain. It is not for real customers: there are no texts,
emails or online payments, no worker, no backups, and its accounts share one password.

- The API is a Vercel Function (`apps/api/api/index.mjs`, project `tastora-api`). Each deployment updates
  its database and adds the test accounts and the test restaurant (`infrastructure/vercel/build-api.sh`).
- The database and the file storage are from Neon, through the Vercel Marketplace. Their settings arrive by
  themselves.
- `REDIS_URL=memory:` replaces Redis. Each process then keeps its own limits, locks and upload tickets, so
  limits are looser, an upload sometimes has to be tried again, and pages ask for news every few seconds
  instead of hearing it at once. A `rediss://` address brings all of that back. Never use `memory:` with
  real customers.
- `apps/api/vercel.json` runs it in Singapore, beside the database.
- The apps have `APP_PROXY_URL`, their own address. They pass requests on to `NEXT_PUBLIC_API_URL`, so that
  sign-in lasts on `*.vercel.app`. Leave it out in production.
- `DEMO_PASSWORD` is the password of `customer@`, `partner@`, `delivery@` and `admin@tastora.test`. Without
  it, a deployment leaves the database alone.
- Repeated work, such as finding a rider, runs only while someone uses the site.

## Containers on your own machine

```bash
podman compose -f infrastructure/podman/compose.yaml up -d --build
```

Services: `postgres`, `redis`, `api`, `worker`, `nginx` on 8080, and two that do
their work and exit: `migrate` and `storage-setup`. All ports are published on localhost only.

Use `podman-compose` 1.6 or later. Ubuntu 24.04 packages 1.0.6, which is too old to wait for health
checks; install a current one with `pipx install podman-compose`. If Podman picks another provider,
set `PODMAN_COMPOSE_PROVIDER` to its path.

Health checks are run by systemd timers. On a host without systemd, services stay in `starting` and
Compose waits forever.

Compose uses the defaults in `compose.yaml`. The `pnpm services:up` and `stack:up` scripts also pass
the root `.env`. The default database password is for local use only.
