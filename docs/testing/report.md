# Test report

Run on 25 December 2026, on one Linux machine with 4 cores: Node 22, PostgreSQL 16 and 17, Redis, SeaweedFS
and Chromium. Razorpay, email, texts and push were local stand-ins.

**Verdict: built and rehearsed, not live.** No known critical defect is open and no test fails. Nothing has run
yet on a real server, a real domain or Vercel. See [Before launch](#before-launch).

## Final acceptance

| Check                                              | State                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| Four apps, each with navigation for its own people | Passes on one machine. Not deployed                                   |
| Customer registration and sign-in                  | Passes                                                                |
| Restaurant onboarding and approval                 | Passes                                                                |
| Menu management                                    | Passes                                                                |
| Search and discovery                               | Passes                                                                |
| Cart and checkout calculations                     | Passes                                                                |
| Razorpay's test mode and cash on delivery          | Cash passes. **Razorpay is open**: tested against a stand-in only     |
| Restaurants accept and prepare orders              | Passes                                                                |
| Delivery partners accept and complete deliveries   | Passes                                                                |
| Live tracking and notifications                    | Passes. No message has gone through a real provider                   |
| Staff manage users, restaurants and orders         | Passes                                                                |
| Commission, refunds and settlements reconcile      | Passes                                                                |
| Unit, integration and browser tests                | Pass                                                                  |
| Security and authorization                         | Pass. No outsider has tried to break in                               |
| Vercel and Podman deployment                       | **Open**: rehearsed with Podman and built with Vercel's own tool only |
| Monitoring, backups and recovery                   | Rehearsed. **Open** on the real server                                |

## Results

| Suite                       |  Passed | Failed | Skipped |
| --------------------------- | ------: | -----: | ------: |
| Unit tests                  |     184 |      0 |       0 |
| API with real services      |     309 |      0 |       0 |
| Worker with real Redis      |      10 |      0 |       0 |
| Browser, desktop and mobile |     110 |      0 |       0 |
| **Total**                   | **613** |  **0** |   **0** |

An earlier version of this report said 334 for the API. That counted 25 tests twice.

The API's tests reached 98.2% of its lines, 90.7% of its branches and 99.0% of its functions, measured in Phase 11. What is left
is mostly the three programs that start things: `main.ts` and two commands. Lint and strict type checks
pass in every package, now also catching promises that nobody waits for.

## By area

| Area                    | Result            | What was checked                                                                                                                                                                                  |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole workflow          | Passed            | One order through all four apps: a restaurant applies and is approved, a customer orders and pays, the kitchen cooks, a partner delivers with the code, the customer reviews, staff see the money |
| Authentication security | Passed            | Argon2id, rotating refresh tokens and their reuse, phone codes, login limits, forged and expired tokens, sessions ended elsewhere                                                                 |
| Role permissions        | Passed            | Every endpoint that needs no login is on a written list. A stranger gets nothing from any endpoint with someone else's ids                                                                        |
| Admin permissions       | Passed            | Each permission opens only its own screens and actions, and changes are in the audit log                                                                                                          |
| Restaurant onboarding   | Passed            | Application, documents, review, refusal, approval, suspension                                                                                                                                     |
| Menu management         | Passed            | Categories, dishes, variants, add-ons, photos, stock per branch                                                                                                                                   |
| Cart calculations       | Passed            | Prices, add-ons, fees, taxes, a price that changed, sold-out dishes. Always worked out by the API                                                                                                 |
| Coupon validation       | Passed            | Dates, minimum, caps, limits per person and in total, two people using the last one at once                                                                                                       |
| Payment webhooks        | Passed, simulated | Signatures, repeats, wrong order, lost answers, late payments, daily comparison                                                                                                                   |
| Refunds                 | Passed, simulated | Full, partial, failed, repeated, never above what was paid                                                                                                                                        |
| Order transitions       | Passed            | Every allowed and refused step, by each kind of person, also when two act at once                                                                                                                 |
| Delivery assignments    | Passed            | Nearest partner first, refusals, no answer, two accepting at once, cash, failed deliveries                                                                                                        |
| Database                | Passed            | Migrations match the schema, checks and unique rules hold without the API, a failed change leaves nothing behind                                                                                  |
| Hostile input           | Passed            | Every one of 196 endpoints was sent broken and oversized input. None answers with a server error                                                                                                  |
| Mobile responsiveness   | Passed            | Over 50 pages at 320, 375, 768, 1024 and 1280 pixels: none scrolls sideways. All browser tests also run on an emulated phone                                                                      |
| Accessibility           | Passed, automatic | The same pages against WCAG 2.1 A and AA with axe. Automatic checks find only part of the problems. Nobody has tried a screen reader                                                              |
| API performance         | Passed            | See below                                                                                                                                                                                         |
| Dependency security     | Passed            | None known in what runs in production. 8 moderate ones in build and test tools (`glob` and `minimatch` under Nest's CLI and Jest), which never see input from outside                             |

## API performance

100 people at once: 80 customers, 12 restaurants, 3 delivery partners and 5 staff, each acting about once a
second. The database held 1,500 restaurants, 30,000 dishes, 50,000 customers and 200,000 orders.

|                            |  Before |  After |
| -------------------------- | ------: | -----: |
| All requests, p50          |  504 ms |  18 ms |
| All requests, p95          | 1746 ms | 103 ms |
| Requests a second          |      65 |    189 |
| Slowest ordinary read, p95 | 2795 ms | 189 ms |
| Failed requests            |       0 |      0 |

In the first run a mistake in the test ended most customers' visits early, so "before" had fewer orders to
place and is, if anything, kind. The 288 requests refused because of it are not counted. The target is a p95 below 500 ms for
ordinary reads. These ones matter most:

| Endpoint                    |   p50 |    p95 |
| --------------------------- | ----: | -----: |
| Restaurants near you        | 19 ms |  66 ms |
| Search dishes               | 28 ms |  88 ms |
| One restaurant              | 16 ms |  86 ms |
| Place an order              | 45 ms | 187 ms |
| Kitchen board               | 28 ms | 144 ms |
| Orders for staff, searching | 35 ms |  99 ms |
| Staff dashboard             | 43 ms | 189 ms |

Measured in Phase 11. Two monthly reports are not ordinary reads: finance took 607 ms and analytics 433 ms at p95.

The API, the database and the 100 people shared one machine, so a server of your own will give other
numbers. Measure again there. Real payment and message providers were left out, as the target says.

## Rehearsal of production

The files in `infrastructure/production` ran as they would on a server, with the domain `tastora.test`, a
certificate from Pebble (the test server of Let's Encrypt's makers), and PostgreSQL 17 in a container.
The first four rows repeat in CI on every push.

| What                                                      | Result                                                                 |
| --------------------------------------------------------- | ---------------------------------------------------------------------- |
| Deploy to an empty server                                 | Works in 23 seconds, without downloads                                 |
| Lose the database, files, Redis and records, then restore | All 200,000 orders identical, by checksum. 49 seconds in total         |
| A version that does not start                             | The version before returns by itself                                   |
| Go back by hand                                           | Works. The API is away for about a second                              |
| Get and renew a certificate                               | Works                                                                  |
| Smoke tests through HTTPS                                 | 12 of 12, also after the restore                                       |
| Socket.IO through Nginx                                   | WebSocket and long polling work. Another site is refused               |
| Webhook address                                           | Answers, and refuses a request without a signature                     |
| Alerts                                                    | All 17 rules tested. Emails for a stopped API and other faults arrived |
| Error reports                                             | A crash in the browser arrives without email, phone or position        |
| Backup of 200,000 orders                                  | 119 MB in 13 seconds, encrypted. A trial restore takes 18 seconds      |

It found these faults, now fixed:

- Started containers kept the lock that prevents two deployments at once, so every later deployment would
  have been refused.
- The migrations image could not find a schema.
- Error reports let the tracker note IP addresses.
- A new server with an empty bucket would have emptied the current backup of the files.
- On Ubuntu 24.04, a security setting kept PostgreSQL from starting and Nginx from loading a renewed
  certificate. Only the run on GitHub's machines showed this.
- In a fresh copy of the code, the database client was made before the package that it needs.

## Defects found and fixed

None was critical. Each has a test or a check that fails if it comes back.

| Defect                                                                                                 | Severity |
| ------------------------------------------------------------------------------------------------------ | -------- |
| Lists, search and staff pages took 1.5 to 2.8 seconds with many restaurants, orders and people at once | High     |
| Two high advisories in packages that Prisma's tools bring along (`effect`, `mysql2`)                   | High     |
| About 30 endpoints answered 500 to text with a zero byte or half a character. Now 400                  | Medium   |
| A signed token without a session id was accepted. Nobody can make one without the server's secret      | Medium   |
| The apps sent no rules against being framed by another site or using the camera and microphone         | Medium   |
| Sign-in pages and the restaurant page were wider than a 320 pixel screen                               | Low      |
| The wide finance table could not be scrolled with a keyboard                                           | Low      |
| In opening hours and partner balances, screen readers heard other words than the ones shown            | Low      |
| A rule in the database was missing from the Prisma schema, so a later migration could have dropped it  | Low      |
| An error for an address outside the API carried the request id `undefined`                             | Low      |

## Blocked

| Check                              | What it needs                                                                                                   |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Paying and refunding with Razorpay | Test mode keys in `.env`, then `pnpm test:sandbox` and three payments by hand. Also the last part of Phase 6    |
| Real emails, texts and push        | Accounts with an SMTP and an SMS provider, texts registered for India (DLT), and a push message to a real phone |
| iPhone and Safari                  | A real iPhone. Only Chromium was used here, also for the phone                                                  |
| Deployment                         | A domain, a server and access to Vercel. See [deployment](../deployment/README.md)                              |

## Before launch

1. Do the blocked checks above.
2. Deploy, run the smoke tests, and watch `./tastora restore check` succeed on the real server.
3. Decide on two gaps: a forgotten password cannot be reset (people with a verified phone can sign in with
   a code), and an expired restaurant licence cannot be replaced.
4. Have someone else try to break in. These tests cover what their author thought of.
