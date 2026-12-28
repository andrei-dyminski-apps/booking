# Development

The commands, the tests and what CI runs. The project itself is introduced in the [README](../README.md).

## Commands

From the repository root, across all packages at once:

```sh
pnpm dev            # Compose services up, then web + api in parallel, deps rebuilt on change
pnpm build          # build every package
pnpm preview        # run the existing web and API builds locally after pnpm build
pnpm lint           # ESLint (formatting check included) + Steiger over the FSD structure of apps/web
pnpm lint:fix       # ESLint --fix: autofixes + reformatting by Prettier
pnpm check-types    # tsc --noEmit
pnpm test           # unit tests: jest in apps/api, vitest in apps/web and packages/contracts
pnpm format         # Prettier over **/*.{ts,tsx,md}
pnpm --filter @repo/api push:keys   # a VAPID key pair for Web Push (prints both keys)
```

`pnpm dev` first runs `docker compose up -d` (Postgres, Redis, Mailpit and an S3-compatible store for photos — the `stripe` profile stays opt-in, and Ctrl+C leaves the containers running; `docker compose down` stops them), then `turbo watch dev`, so it is dependency-aware: edit a schema in `packages/contracts` and turbo rebuilds it and restarts `apps/api`, while `apps/web` picks the change up with its own watcher.

`pnpm preview` runs `next start` and the compiled Nest API together using the root `.env`. Run `pnpm build` first and keep the local Compose services running with the database schema already migrated. Open the frontend at the port set by `WEB_PORT` (`http://localhost:3100` with `.env.example`).

`pnpm format` stays the only way to format `.md` — ESLint does not parse them. It runs from the root only; packages have no local `format` scripts.

Targeted runs — through turbo filters:

```sh
pnpm turbo run dev --filter=@repo/web
pnpm turbo run build --filter=@repo/api
pnpm turbo run lint --filter=@repo/ui
```

Database (`apps/api`, Prisma 7; the CLI picks up the root `.env` itself through `prisma.config.ts`):

```sh
pnpm --filter @repo/api db:migrate    # create/apply migrations (dev)
pnpm db:seed                          # load demo data (shortcut for `pnpm --filter @repo/api db:seed`, run from the root)
pnpm photos:seed <folder>             # put the demo's pictures into the bucket, once per bucket, before db:seed
pnpm --filter @repo/api db:generate   # regenerate the client (also runs in postinstall)
pnpm --filter @repo/api db:deploy     # apply committed migrations (production; never `migrate dev`)
```

Prisma 7 removed the automatic steps that v6 performed: `db:migrate` no longer runs the seed script and no longer regenerates the client. After changing `schema.prisma` run `db:generate` yourself, and after recreating the database run `db:seed`.

Stripe (`apps/api`, against the sandbox the root `.env` names; a live key is refused):

```sh
pnpm --filter @repo/api stripe:sync-countries    # rewrite the payout countries snapshot from Stripe's country specs (read-only)
pnpm --filter @repo/api stripe:probe-countries   # do the payout countries offered match what Stripe opens?
pnpm --filter @repo/api stripe:probe-transfer acct_…   # can the platform pay this connected account?
```

The payouts form offers the countries of a snapshot in the repository (`apps/api/src/payout/infrastructure/payout-countries.snapshot.ts`) — the API never asks Stripe for them, since the country specs are a list Stripe can take twenty seconds to send. `stripe:sync-countries` rewrites the snapshot from the specs and prints the countries added and removed and those whose currency changed; it only reads, so any key of the platform's account will do, and the [scheduled workflow](#continuous-integration) runs it weekly. A country Stripe transfers to that the platform does not want to offer goes into `EXCLUDED_PAYOUT_COUNTRIES` (`payout-countries.reading.ts`). Each account is opened in its country's `default_currency`, while Stripe checks an account by rules of its own. The probe first checks that the snapshot still matches the specs and was read for the same platform country, then opens an account in every country the platform transfers to — through the adapter, with the body a host's request sends — closes it at once (a country with no spec or in `EXCLUDED_PAYOUT_COUNTRIES` is not asked about, since the list leaves it out by design), and prints each country and its currency beside the list's answer; it exits `1` when any disagree. Opening proves the account can exist, not that a transfer reaches it: that still takes onboarding finished and a transfer sent. A country the list offers and Stripe refuses is also caught at runtime — the host gets `400 PAYOUT_COUNTRY_UNSUPPORTED` and the country leaves the list until a restart.

For a platform in Poland the probe found that the United States and Canada open only with `merchant` `card_payments` requested beside the transfers (`MERCHANT_COUNTRIES` in the adapter). The country specs do not say so; a country that needs it and is missing from the list is asked for again with `merchant` at once, and a warning in the API's log names the country to add, so a host there is never refused for it; their onboarding asks for a business profile and a bank account as well. `stripe:probe-transfer` is the check the first probe cannot make: given an account a host opened through the app and finished onboarding in by hand — the embedded form is the only way, Stripe refuses the terms of service over the API for an Express account — it takes a test charge on the platform and sends a transfer funded by it through the adapter. A sandbox refuses a transfer to an account whose `stripe_transfers` is not active, so a transfer that goes through is a real answer.

The account for `stripe:probe-transfer` does not have to come from the app: in the sandbox one opened over the API with `dashboard: "none"`, test identity data, `defaults.profile.business_url` (`https://accessible.stripe.com`) and the terms-of-service attestation reaches `stripe_transfers` `active` with the same recipient-only configuration. Checked that way (2026-11-18, platform in Poland), a USD transfer reaches DE, GB and CH accounts, converted on the way in. When such a transfer is reversed the platform gets back exactly the USD amount, and the exchange-rate movement and rounding fall on the host's balance.

The container keeps its data in the `db-data` volume, so `docker compose down` and `up -d` preserve the bookings. Data is lost only with `docker compose down -v` — which is also the only way to change `POSTGRES_*`, since those apply when the volume is first initialized.

Tests:

```sh
pnpm test           # unit, *.spec.ts next to the code; no database needed
pnpm test:e2e       # e2e, apps/api/e2e/specs/*.e2e-spec.ts; needs the database from docker-compose running
pnpm test:browser   # the browser suite, apps/web/e2e; starts a stack of its own, needs Docker
pnpm test:browser:stripe   # the same suite with Stripe's side real, against the sandbox of .env
pnpm test:browser:live     # the scenarios for every target, against the live demo
pnpm test:load      # 200 guests racing for the same nights, k6 in Docker
```

`pnpm test` covers both applications, with a runner each: **Jest** in `apps/api`, where the specs run a service against fakes of its repositories through Nest's testing module, and **Vitest** in `apps/web` and in `packages/contracts` — the latter for `nightlyPrice` and `refundQuote`, the rules a night of a stay is priced by and a cancellation refunds by on both sides of the wire. What has a spec on the frontend is deliberately narrow — a parser whose input somebody else writes, which today means `?next=` after signing in ([`next-path.ts`](../apps/web/src/shared/lib/next-path/next-path.ts)) and the `Set-Cookie` the proxy re-issues ([`session-cookies.ts`](../apps/web/src/shared/api/session-cookies.ts)). Both are security decisions that a diff does not show, and neither is a component: a component that would break is one `check-types` and Steiger already refuse.

All of them run through turbo, which builds `@repo/contracts` first — the specs import its schemas as values, and unlike `lint` and `check-types` they need the compiled `dist/`, not the sources.

The e2e tests wipe the tables before every test — do not run them against a database whose data you care about. Photos they put into a bucket of their own in the Compose store (`apps/api/e2e/support/storage.ts`), whatever bucket the root `.env` names.

`pnpm test:browser` is the browser suite of [`apps/web/e2e`](../apps/web/e2e): Playwright, Chromium, the scenarios of [`docs/e2e-scenarios.md`](e2e-scenarios.md). It needs no running stack and touches none — it builds both applications and starts a hermetic stack of its own ([`apps/web/e2e/stack.ts`](../apps/web/e2e/stack.ts)): a Postgres and a Redis in the Docker Compose project `booking-e2e` on ports 5433 and 6380, recreated empty on every run and seeded with the demo data, a stand-in for Stripe on 3202 ([`apps/web/e2e/stripe`](../apps/web/e2e/stripe)), the API's production build on 3201 sending its Stripe calls there (`STRIPE_STAND_IN_URL`), and `next start` on 3200 with its Data Cache in memory (`DATA_CACHE_IN_MEMORY`). So it runs beside `pnpm dev` and never reaches the development database. The first run needs the browser: `pnpm --filter @repo/web exec playwright install chromium`. The report lands in `apps/web/playwright-report` (`pnpm --filter @repo/web exec playwright show-report`), and a failure leaves its trace, screenshot and video in `apps/web/test-results`, beside the output of the three servers (`test-results/servers/api.log`, `web.log`, `stripe.log`), which goes there rather than into the reporter's. The containers stay up after a run; `docker compose -p booking-e2e down` stops them.

`pnpm test:browser:stripe` runs the same suite against the same stack with Stripe's side real (`E2E_TARGET=stripe`, [`apps/web/e2e/target.ts`](../apps/web/e2e/target.ts)): the scenarios marked for every target and for real Stripe only in [`docs/e2e-scenarios.md`](e2e-scenarios.md) — tagged `@every-target` and `@real-stripe-only` in the specs — on the desktop alone. It is how the payment and payout paths are checked against Stripe before anything else is trusted with them. The two Stripe keys are the one thing it takes from the root `.env`, and only test keys are accepted; the API runs in production mode, as deployed — so the sandbox has to be a platform account in the snapshot's country (`PAYOUT_PLATFORM_COUNTRY`, Poland today), or the API refuses to start and the reason is in `test-results/servers/api.log` — under a `STRIPE_SITE` new on every run, so a developer's own stack and its `stripe listen` hear the run's events and leave them alone, and the other way round. Stripe's events reach the run's API through two `stripe listen` processes the suite starts and stops itself — the Stripe CLI of `@repo/web`'s dev dependencies, run on the host because the API listens on 127.0.0.1 — signed with the secret the CLI keeps for the key; their output goes to `test-results/servers/stripe-payments.log` and `stripe-payouts.log`. A stay is paid with the test card in Stripe's own form. It writes to the sandbox — payments, refunds and, through the payouts scenario, a connected account per run that the application has no way to close — so it is run on purpose, never in CI and never retried: a failure on Stripe's side is what it exists to show.

`pnpm test:browser:live` runs the scenarios marked for every target against the live demo (`E2E_TARGET=live`, [`apps/web/e2e/live.ts`](../apps/web/e2e/live.ts)), on the desktop, starting nothing and building only the contract. It signs in as two accounts of the suite's own there, a guest and a host, whose password is `E2E_LIVE_PASSWORD` — in the root `.env` locally, a repository secret for [`.github/workflows/live.yml`](../.github/workflows/live.yml), which runs it every morning and on demand, apart from the pull request checks. The demo's seed writes both accounts, so the API's service on Railway has the same `E2E_LIVE_PASSWORD` ([Seeding the deployed database](deployment.md#seeding-the-deployed-database)). To replace either account, verify a real mailbox through sign-up and configure its address through `E2E_LIVE_GUEST_EMAIL` or `E2E_LIVE_HOST_EMAIL`. A missing or blocked account fails the run. The demo's own accounts are never used, so a visitor's lists stay theirs. A scenario creates its listing as the suite's host and pays with the test card in Stripe's own form, through the demo's Stripe sandbox; before the scenarios and after them the suite cancels every stay of its guest that can still be cancelled and retires every listing of its host, so the demo is left as the run found it — a stay that has begun, ended early or been reviewed cannot be taken back and stays, on a retired listing. A stopped demo (Railway's edge answering for the API, `x-railway-fallback`) skips every scenario with a notice; a demo that is up and answers badly fails the run. The whole run is one visitor to the rate limiter — Vercel writes the address itself — so it keeps a pace ([`apps/web/e2e/pace.ts`](../apps/web/e2e/pace.ts)): eight sign-ins a minute of the API's ten, and a pause before a test whenever a route's budget the answers report runs low, kept in one file for the machine across runs, since the limiter remembers the address rather than the run. The password stays out of everything a run keeps: there is no trace and no HTML report on this target — a failure is read from the log and its screenshot and video in `apps/web/test-results`, which the workflow uploads without the error context, whose page snapshot reads every field. It writes to the live demo, so locally it is run on purpose.

Linting is strict: `--max-warnings 0` combined with `eslint-plugin-only-warn` means any remark fails the check. Formatting falls under the same umbrella through `eslint-plugin-prettier` — a file that drifted from `.prettierrc` fails `pnpm lint`. One command fixes it: `pnpm lint:fix`. Both `pnpm lint` and `pnpm check-types` must pass before a push.

The shared presets also lint Tailwind class lists with [`eslint-plugin-better-tailwindcss`](https://github.com/schoero/eslint-plugin-better-tailwindcss) (`packages/eslint-config/tailwind.js`, in `apps/web` and `packages/ui`): class order, duplicate or conflicting classes, unknown classes and deprecated or non-canonical spellings (`break-words` → `wrap-break-word`) are remarks, and `pnpm lint:fix` repairs all but the unknown and conflicting ones. The plugin reads the design tokens and `@source` directives from `packages/ui/src/styles/globals.css`, so a class from a custom `@theme` token is known to it. Line wrapping of class lists is off: Prettier does not wrap strings, and re-wrapping would rewrite every shadcn primitive on each `shadcn add`.

In `apps/web` the same script runs [Steiger](https://github.com/feature-sliced/steiger) after ESLint: the frontend is organized by Feature-Sliced Design, and Steiger owns that half of the checks entirely — layer boundaries, cross-imports between slices, sidesteps of a public API and the shape of the tree. ESLint keeps only the ordinary rules; it resolves nothing, and duplicating architecture rules there would just give them a second place to drift. The layout is described in [apps/web/README.md](../apps/web/README.md).

## Photos

Locally the bucket is a container, `storage` of `docker-compose.yml`: [RustFS](https://rustfs.com), which speaks S3's API on port 9000 and creates its two buckets at start — `staydesk-photos-local` for the running application and `staydesk-photos-test` for the e2e specs. The values of `.env.example` name it. How a photo travels is in [Photos of listings](catalogue.md#photos-of-listings).

A photo is prepared inside the API's own process, one at a time, with libvips held to one thread. What that takes, measured on 2026-12-28 on files of about 25 megapixels, each in a process of its own at about 95 MB before it:

| File                     | Peak memory | Time  |
| ------------------------ | ----------- | ----- |
| JPEG                     | 364 MB      | 3.6 s |
| JPEG, turned by its EXIF | 372 MB      | 4.6 s |
| Progressive JPEG         | 369 MB      | 3.7 s |
| PNG                      | 426 MB      | 3.7 s |
| Interlaced PNG           | 456 MB      | 3.8 s |

So the worst file adds about 360 MB for a few seconds, over the 190 MB the deployed API runs in. Four bounds hold that figure: `MAX_PHOTO_PIXELS`; what an interlaced picture may unpack into, since 16 bits a channel double it (refused past about 12 megapixels with four channels); and the height and the area of the largest variant, 4,000 pixels and 6.4 megapixels, since encoding takes as much as the variant is large. Raising any of them, or the queue's concurrency of one, means measuring again.

## Load test

```sh
pnpm test:load     # needs Docker; builds the API, takes about a minute
```

Two hundred guests ask for the same two nights of one listing at the same moment, ten rounds over with other nights each time. It is a [k6](https://k6.io) script, [`apps/api/load/booking-rush.ts`](../apps/api/load/booking-rush.ts), run in a container against the production build of the API, on a Postgres and a Redis of its own that are removed afterwards. The run fails unless every round ends with exactly one hold and 199 answers of `409`.

Measured on 2026-12-26, two runs, one API process with Prisma's default pool of ten connections:

| Requests | Holds | `409` | Other | Median     | p95        | Slowest    |
| -------- | ----- | ----- | ----- | ---------- | ---------- | ---------- |
| 2,000    | 10    | 1,990 | 0     | 385–389 ms | 645–659 ms | 757–847 ms |

The times are what a queue looks like from inside: every request of a round waits for the same row lock, so the last guest waits for the 199 before them. They come from a Ryzen 9 9950X with everything on one machine, so read them as the shape of the thing rather than as what the deployment does. It is not part of CI, where a shared runner would make the figures noise; that only one request of ten wins is checked there by the e2e specs.

## Continuous integration

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every pull request and on every push to `main`, as three jobs:

- **checks** — `pnpm lint`, `pnpm check-types`, `pnpm test`, `pnpm build`, the same commands as locally, over a root `.env` copied from `.env.example`. The build needs no running API: every page of `apps/web` that reads it is dynamic. A second web build uses a loopback Sentry DSN with source map upload disabled and checks that the client bundles include the DSN without `BrowserTracing`.
- **e2e** — Postgres 17 and Redis 7 as service containers with the credentials `docker-compose.yml` uses, the photo store from that file itself, the committed migrations applied by `db:deploy`, then `pnpm test:e2e`. `STRIPE_SECRET_KEY` and `STRIPE_PAYMENT_WEBHOOK_SECRET` are placeholders set on the job: every spec that boots the whole application needs them to start, and no spec depends on Stripe accepting them — the payment spec swaps the gateways for offline ones. A background job may still reach Stripe (the payout sweep finds the payable stay `payout.repository.e2e-spec.ts` writes); Stripe refuses the placeholder key, and the job only logs it.
- **browser** — `pnpm test:browser` in two shards (`--shard`), each a job on a runner of its own that builds both applications and starts its hermetic stack in Docker there, as it does locally; a `browser` job that passes only when both did keeps the required check's name. Chromium comes from a cache keyed by the Playwright version, and the builds replay from the **checks** job's Turbo cache, read and never written back — an earlier run's, since the jobs run side by side, so a package this change touched is built here; the suite's own files are not inputs of the frontend's build, so a change to a test alone replays it. One retry, and a test that passed only on it is reported as flaky; one worker per shard. Each shard's HTML report, which holds a failure's traces, screenshots and videos, is kept on every run, and the servers' output beside it when the shard fails, as artifacts; a shard stops itself after eight minutes, so a hang still leaves both rather than a cancelled job. It has no path filter, since a change to `@repo/contracts` or `@repo/ui` reaches a screen without touching `apps/web`, and a shard's budget is ten minutes — one that nears it is the signal to add another.

The **checks** job carries Turbo's local cache (`.turbo/cache`) between runs with `actions/cache`, so a package whose inputs did not change replays its result instead of running again. `TURBO_CACHE_MAX_AGE` and `TURBO_CACHE_MAX_SIZE` on the job keep it from growing with every run: Turbo evicts entries older than a week, then the oldest ones until the cache fits in 1 GB. The e2e job has no cache to carry, since `test:e2e` is never cached. A newer push to a pull request cancels its run in progress — on `main` every commit's run finishes, so each merge keeps a status of its own — and a job that runs past 20 minutes is stopped (a shard of the browser suite past ten).

What ships afterwards is in [Deployment](deployment.md#deployment): the frontend to Vercel, the API to Railway from `.railway/railway.ts`, with the committed migrations applied before the new instance starts.

[`.github/workflows/payout-countries.yml`](../.github/workflows/payout-countries.yml) runs every Monday at 06:00 UTC and on demand: it runs `stripe:sync-countries` and, when the payout countries snapshot changed, pushes it to the `payout-countries-sync` branch and opens a pull request into `main` — merging it is the decision to offer the countries it adds. It needs two repository secrets: `STRIPE_COUNTRIES_KEY`, a key of the platform's Stripe account (a restricted one allowed to read the account and the country specs is enough), and optionally `PAYOUT_COUNTRIES_PR_TOKEN`, a token with read and write access to contents and pull requests — a pull request the workflow's own token opens starts no workflow, so without it CI runs on the proposal only once its branch is pushed to by hand. "Allow GitHub Actions to create and approve pull requests" has to be on in the repository's Actions settings.

## Demo data

`pnpm db:seed` replaces the demo data in one transaction. It creates the three [demo logins](../README.md#try-it) and additional accounts that share the same password. For example, `ines@example.com` hosts and has Trips of her own. Two accounts named Alex Morgan make it possible to try disambiguating name lookups.

The 60 active listings cover 41 cities across mainland Europe, from Porto and Madrid to Oulu, Athens and Kyiv. Istanbul listings are in European districts. The listings span multiple price ranges, capacities, time zones and cancellation policies. Some have upcoming bookings. Others keep an open calendar. Several have weekday rates, date overrides or a discounted non-refundable rate.

The guest and host accounts have upcoming and finished stays, reviews to read and write, conversations with read and unread messages, and waitlist entries. The catalogue has reviews with different ratings on the same listing. Cancelled and expired stays free their nights and include examples in the notification inbox. A retired Warsaw guesthouse is still visible in the guest's booking history.

The pictures of the listings are not in the repository. They come from Unsplash, whose terms let no script download them, so `pnpm photos:seed <folder>` reads them from a folder on the disk, under the file names Unsplash gives (a number before the name and folders inside are ignored), and stops before the first one if any is missing. Crop each to 3:2 at 2880 × 1920 first: the run stops at a file over the 25 megapixels a photo may hold, and names it. It puts them through the worker's own code and writes the result into the bucket under `photos/seed-…`, with an index of what is there; it is needed once per bucket and skips what it finds. `pnpm db:seed` reads that index and writes a row for every picture in it, so a reseed uploads nothing, and over a bucket without them the listings simply have no photos. Who took each one is in [Photo credits](photo-credits.md).

Stay dates are relative to each run. The seed stores the price breakdown for every booking. Notifications stay in the app, and the seed makes no payment or delivery requests.

## Installing dependencies

Through pnpm only — `npm install` and `yarn` break `pnpm-lock.yaml`.

```sh
pnpm add <pkg> --filter @repo/web     # into a specific workspace
pnpm add -D <pkg> --filter @repo/api
pnpm add -w <pkg>                     # repository-wide tooling
```

Internal packages are wired in as `"@repo/ui": "workspace:*"`.

## Build cache

Turborepo caches task results locally in `.turbo`. Cacheable tasks are described in `turbo.json`; `dev` is not cached (`cache: false`, `persistent: true`) but depends on `^build` — otherwise the apps would start before `@repo/contracts` is built.

[Remote Caching](https://turborepo.dev/docs/core-concepts/remote-caching) through Vercel is optional: `pnpm turbo login`, then `pnpm turbo link`.

## Useful links

- [Glossary](glossary.md) — the domain, the money flows and the architecture in plain words, from "hold" and "payout reservation" to "set aside" and "BFF"
- [Turborepo: tasks](https://turborepo.dev/docs/crafting-your-repository/running-tasks) and [filters](https://turborepo.dev/docs/crafting-your-repository/running-tasks#using-filters)
- [Next.js App Router](https://nextjs.org/docs/app)
- [NestJS](https://docs.nestjs.com)
