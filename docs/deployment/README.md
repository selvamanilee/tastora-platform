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

## Settings that production needs

| Variable      | Notes                                                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`    | `production`. Cookies are then sent only over HTTPS                                                                                                         |
| `AUTH_SECRET` | `openssl rand -base64 48`. The API refuses to start with the example. Changing it cancels access tokens and codes; people stay signed in                    |
| Messages      | See [Messages](#messages)                                                                                                                                   |
| `STORAGE_*`   | Any S3-compatible service, such as Amazon S3 or Cloudflare R2. Set `STORAGE_PUBLIC_ENDPOINT` only if browsers reach it at another address than the API does |
| `RAZORPAY_*`  | See [Payments](#payments)                                                                                                                                   |

Keep the bucket private, with versioning off. The key needs to read, write and delete objects. Run
`node dist/cli/setup-storage.js` once with a key that may also change the bucket, and again whenever
`CORS_ORIGINS` changes: it creates the bucket, lets the web apps upload to it, and expires unused
uploads. Compose does this in `migrate`. The SeaweedFS container is for local use.

Create the first administrator from a shell on the server, after registering the account:

```bash
podman exec <api container> node dist/cli/grant-admin.js you@example.com
```

The API and the web apps must share a parent domain, such as `api.tastora.in` and
`partner.tastora.in`. The refresh cookie is `SameSite=Strict`, so people cannot stay signed in on
`*.vercel.app` preview addresses.

## Messages

Give the API and the worker the same values. `console` is refused in production.

| Variables                                                                       | Notes                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `SMS_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Needed for ordering, because orders need a verified phone. Register sender and wordings for India (DLT) |
| `EMAIL_PROVIDER=smtp`, `SMTP_URL`, `EMAIL_FROM`                                 | Any SMTP service. Set up SPF, DKIM and DMARC for the domain, or emails land in spam                     |
| `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_CONTACT`               | From `pnpm push:keys`. Keep them: with new keys, everybody's browser has to sign up again               |
| `CUSTOMER_APP_URL`, `PARTNER_APP_URL`, `DELIVERY_APP_URL`                       | For the worker. Links in emails lead there                                                              |

The worker also needs `DATABASE_URL`. It must reach the provider and the push services over HTTPS. Watch
Messages in the admin portal: it shows what failed and warns when messages wait for more than three
minutes. The logs of the worker name each message by its id, never by address.

Proxies must pass WebSocket on to the API, as `nginx/default.conf` does.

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

## Web apps on Vercel

Create one project per app with its folder as the root directory, and set `NEXT_PUBLIC_API_URL`. The
build stops if it is missing. Add each app's origin to the API's `CORS_ORIGINS`.
