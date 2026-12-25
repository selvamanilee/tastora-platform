# When something goes wrong

Commands run on the server, in `/opt/tastora`. Start with this one:

```bash
./tastora status
```

## Go back to the version before

A version that does not start is replaced by itself. For one that starts but misbehaves:

```bash
./tastora rollback
```

It takes a few seconds and needs no network, because the images of the last version stay on the server. The
database keeps its newer migrations, which the older version can work with (see
[Database migrations](README.md#database-migrations)). Running it again returns to the newer version.

To go further back, name any commit that was deployed. Its image comes from GitHub, so log in there first
with `podman login ghcr.io`, or run the Deploy workflow of that commit again:

```bash
./tastora deploy <commit>
```

Go back in each Vercel project too if the fault is in an app: Deployments, the one before, Instant
Rollback. Then revert the change on `main`, or the next push brings it back.

## Backups

Every six hours, and before each deployment, the server saves:

- the whole database, which is read back and compared after it is stored;
- the files of the storage bucket. What was deleted or replaced stays for 30 days in `files-removed`.

Everything is encrypted before it leaves the server. Database backups are kept for 30 days. You lose at most
the last six hours, or a few minutes with a managed database that has point-in-time recovery. **Use that
first** when only the database is affected.

Redis is not in the backup. It holds codes, limits and queues. Losing it means that some people ask
for a new code. Orders, payments and messages to send are in the database, and the worker picks them up
again.

Once a month, check that the latest backup can be restored. This uses a database of its own and removes it:

```bash
./tastora restore check
```

## Restore the database

Restoring goes into an **empty** database, never over the old one, so nothing is lost if you chose wrongly.

1. Stop what writes. Customers now see that Tastora is unavailable.

   ```bash
   ./tastora compose stop api worker backup
   ```

2. Choose a backup.

   ```bash
   ./tastora restore list
   ```

3. Create an empty database beside the old one. With the container:

   ```bash
   podman exec tastora_postgres_1 createdb --username tastora tastora_restored
   ```

4. Put its name into `DATABASE_URL` in `.env`, and restore.

   ```bash
   ./tastora restore database <name>
   ```

5. Start the version that runs now. This also applies migrations that are newer than the backup.

   ```bash
   ./tastora deploy <version from ./tastora status>
   ```

6. In the admin portal, run Reconciliation for each day since the backup. It finds payments that Razorpay has
   and the restored database lacks. Refund those, because their orders are gone.
7. Remove the old database when you are sure.

## Restore files

This copies back what the bucket lacks and changes nothing else:

```bash
./tastora restore files
```

## The server is gone

You need the copy of `.env`, and the access to the backup bucket that is in it.

1. Set up a new server as in [Set up the server](README.md#set-up-the-server), with that `.env`.
2. Point `API_DOMAIN` at it, and run `./tastora certificate`.
3. If the database was on the old server, restore it **before** the first deployment. `TAG` is the version
   to take the tools from: the last commit that was deployed. Log in with `podman login ghcr.io` first.

   ```bash
   TAG=<version> ./tastora restore list
   ```

   ```bash
   TAG=<version> ./tastora restore database <name>
   ```

4. If the files bucket is gone as well, do the same with `restore files`.
5. Deploy, and correct `SERVER` and `SERVER_KNOWN_HOST` at GitHub.

   ```bash
   ./tastora deploy <version>
   ```

6. Run the smoke tests.

## A secret leaked

Change it at its source, then in `.env`, then start again with `./tastora deploy <current version>`.

| Secret                              | Also                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `AUTH_SECRET`                       | Access tokens and codes stop working at once. To sign everybody out, also revoke all rows in `sessions` |
| `RAZORPAY_*`                        | Change the webhook's secret in Razorpay's dashboard at the same moment                                  |
| `DATABASE_URL`, `POSTGRES_PASSWORD` | Change the user's password with `ALTER USER` first. The container only reads it when it is created      |
| `BACKUP_PASSWORD`                   | Use a new bucket. The old backups still open with the old password                                      |
| `WEB_PUSH_*`                        | People have to switch on push messages again                                                            |

## Alerts

| Alert                    | What to do                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `ApiDown`                | `./tastora logs api`. If it began with a deployment, `./tastora rollback`                                                              |
| `SiteDown`               | For an app, look at Vercel. For the API, `./tastora logs nginx`, DNS and the certificate                                               |
| `ServiceDown`            | Database: its provider, or `./tastora logs postgres`. Cache: `./tastora logs redis`. Worker: `./tastora logs worker`                   |
| `ManyErrors`             | The error tracker or `./tastora logs api` shows which. After a deployment, go back                                                     |
| `PaymentWebhooksRefused` | The secret differs from Razorpay's, or somebody is trying. Payments are still found, minutes later, because Tastora also asks Razorpay |
| `OrdersNotAnswered`      | The API's background jobs do not run. Restart it: `./tastora compose restart api`                                                      |
| `Slow`                   | Look at the traces, then at the database's own statistics                                                                              |
| `MessagesWaiting`        | `./tastora logs worker`, then Messages in the admin portal                                                                             |
| `MessagesFailing`        | The provider's status page, credit and credentials                                                                                     |
| `RefundsFailed`          | Refunds in the admin portal. Often the balance at Razorpay is too low                                                                  |
| `PaymentsUnmatched`      | Reconciliation in the admin portal                                                                                                     |
| `BackupOld`              | `./tastora logs backup`, then `./tastora backup`                                                                                       |
| `CertificateEnding`      | `./tastora logs certbot`. Port 80 must be open and DNS must point here                                                                 |
| `DiskFilling`            | `df -h`, `podman system df`                                                                                                            |
| `MemoryLow`              | `podman stats`                                                                                                                         |
| `Restarting`             | `./tastora logs api` or `worker`                                                                                                       |
