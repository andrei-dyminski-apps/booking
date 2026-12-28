<img src="apps/web/app/icon.svg" alt="" width="56" height="56">

# StayDesk

[![CI](https://github.com/andrei-dyminski-apps/booking/actions/workflows/ci.yml/badge.svg)](https://github.com/andrei-dyminski-apps/booking/actions/workflows/ci.yml)

StayDesk (the repository is `booking`) is a stay-booking marketplace built as a Turborepo monorepo: a Next.js 16 frontend, a NestJS 11 API, PostgreSQL through Prisma 7, Redis behind BullMQ, and Stripe for the money. Guests hold nights and pay for them, hosts publish listings and are paid out, an admin deals with what the background jobs could not. One zod contract in `packages/contracts` is the single description of the API for both sides.

**Live demo: <https://staydesk.dev>** — the web on Vercel, the API with PostgreSQL and Redis on Railway. Sign in with one of the [demo logins](#try-it) and pay with a Stripe test card; the data is reset from time to time. The API can be read and tried out there too, at <https://staydesk.dev/api/docs>.

<img src="docs/images/double-booking.gif" alt="Two guests press &quot;Hold these dates&quot; for the same nights at the same moment: one is taken to payment, the other is told the nights are gone" width="100%">

Two guests press **Hold these dates** for the same nights at the same moment. One is taken to the payment form; the other is told the nights are no longer free, shown the calendar as it is now, and offered the waitlist. Which one wins is decided by the database, not by the browser (see [Concurrent booking](docs/booking-and-payments.md#concurrent-booking)).

|                                                      |                                                                      |
| ---------------------------------------------------- | -------------------------------------------------------------------- |
| ![The catalogue of stays](docs/images/catalogue.png) | ![A listing with its availability calendar](docs/images/listing.png) |
| A catalogue beside its map, the filters in the URL   | A listing with the calendar and the booking form                     |

<p>
  <img src="docs/images/catalogue-mobile.png" alt="The catalogue on a phone, as a list" width="32%">
  <img src="docs/images/catalogue-map-mobile.png" alt="The catalogue on a phone, as a map behind the Map button" width="32%">
  <img src="docs/images/listing-mobile.png" alt="A listing on a phone" width="32%">
</p>

On a phone the list and the map take turns behind one button, and a listing reads top to bottom.

![A guest's trips](docs/images/trips.png)

## What it does

- **Catalogue and listings.** A keyset-paged, filtered and ordered catalogue; a nightly price that is a default plus weekday and date exceptions; a calendar of the nights already held; JSON-LD, a sitemap and `noindex` rules so a crawler reads it the way a person does.
- **Photos.** Uploaded from the browser straight to a private bucket, re-encoded by a worker into three widths without the metadata a phone writes, served from the site's own address.
- **Booking and payment.** A fifteen-minute hold, paid through Stripe Elements; the hold is an authorization and the stay is captured when it is confirmed. A waitlist for nights somebody else holds.
- **Cancellation and refunds.** A policy frozen onto each stay, host cancellations with a fee, ending a stay early for the unused nights, a partial refund by an admin, a non-refundable rate for a discount.
- **Hosts.** Payouts through Stripe Connect once the stay has begun, with the fees a host owes withheld from them.
- **Everybody.** Reviews from both sides of a stay, messages between a guest and a host, notifications over one Server-Sent Events stream per browser.
- **Admin.** Accounts, listings, and the money that waits for a person: provider events the worker gave up on, refunds a bank sent back, stuck refunds and payouts.

The full plan, phase by phase, is in [docs/plan.md](docs/plan.md).

## Architecture

```mermaid
flowchart LR
  Browser["Browser"] -->|"/api/*"| Web["apps/web\nNext.js 16 (Vercel)"]
  Web -->|"BFF proxy, server renders"| Api["apps/api\nNestJS 11 (Railway)"]
  Api --> Pg[("PostgreSQL\nPrisma 7")]
  Api --> Redis[("Redis\nBullMQ, pub/sub")]
  Api <-->|"PaymentIntents, transfers"| Stripe["Stripe"]
  Stripe -->|"signed webhooks"| Api
  Contracts(["packages/contracts\nzod schemas"]) -.-> Web
  Contracts -.-> Api
```

The browser never talks to the API: it calls `/api` on the frontend's own origin and a route handler forwards the request, so the session stays a first-party cookie on every host, preview deployments included. Details are in [Deployment](docs/deployment.md#deployment) and in [apps/web/CLAUDE.md](apps/web/CLAUDE.md).

## Interesting decisions

- **A double booking is closed three times.** The create transaction locks the listing row (`SELECT ... FOR UPDATE`) so competing requests queue and the second gets an honest `409`; an `EXCLUDE` constraint over `daterange(from, to)` makes two overlapping active stays unwritable even for a buggy service; a BullMQ job releases an unpaid hold at its deadline, and a repeatable sweep catches the ones whose job a Redis restart dropped. A [load test](docs/development.md#load-test) sends 200 guests after the same nights at once: one hold, 199 refusals. [Concurrent booking](docs/booking-and-payments.md#concurrent-booking).
- **Webhooks are an inbox.** A delivery is verified over the raw body, written to `payment_events` and answered `200` at once; a worker handles it afterwards. Every handler is idempotent, every write to Stripe goes under an idempotency key, a failing event is retried with a growing pause and, after a fixed number of attempts, set aside and put in front of an admin instead of being retried for good. [Payments](docs/booking-and-payments.md#payments).
- **A hold is authorized, the stay is captured.** Charging at once turns a payment that lands on a lapsed hold into a full charge and a full refund, with Stripe keeping its fee on both. With manual capture a late payment is simply cancelled. Methods that cannot be authorized stay on immediate capture, and the code says which is which.
- **Money is whole cents, named by its unit.** Columns are `*_cents`, contract fields `*Cents`, and both sides parse them into a branded `Cents` type, so a dollar figure where cents are meant does not compile. Turning cents into a currency happens at one edge in the frontend.
- **Rules both sides read live in the contract.** `nightlyPrice`, `refundQuote` and `hostShare` are pure functions in `@repo/contracts`: the screen states a refund by the same function the API pays it by.
- **Sessions are hand-written and rotate.** argon2id, a JWT pair in httpOnly cookies scoped to different paths, refresh tokens burned on every use with reuse detection that revokes the whole family. [Authentication](docs/authentication.md#authentication).
- **Long work holds a lease, not a transaction.** Anything that calls Stripe runs under a per-booking lease the holder renews, so a slow provider never pins a database connection and a crashed worker cannot hold a stay for good. [Leases](docs/booking-and-payments.md#leases).

## Try it

The [live demo](https://staydesk.dev) and the local seed offer these demo accounts. All share the `DEMO_PASSWORD` configured for that environment (`password123` in `.env.example`).

| Account             | What it is for                                          |
| ------------------- | ------------------------------------------------------- |
| `guest@example.com` | Books stays; has finished stays waiting for a review    |
| `owner@example.com` | Hosts the harbour loft and has a conversation to answer |
| `admin@example.com` | Reads everything and works the money screens            |

Pay for a hold with the Stripe test card `4242 4242 4242 4242` (any future expiry, any CVC); the other test cards are in [Payments](docs/booking-and-payments.md#payments). To see the double-booking race yourself, sign in as two different users in two browsers, open the same listing and press **Hold these dates** for the same nights together.

When `DEMO_PASSWORD` is set on the frontend, the home page links to prefilled sign-in forms for all three demo accounts. After sign-in, the guest opens the catalogue, the host opens the dashboard, and the admin opens the payments screen.

## Requirements

- Node.js 26 (CI, Railway and Vercel run it too)
- pnpm 12 — any pnpm from 10 on switches to the exact version in the `packageManager` field by itself (`npm i -g pnpm`; Node 26 no longer bundles corepack)
- Docker (for the local PostgreSQL and Redis)

## Quick start

```sh
pnpm install
cp .env.example .env
# put the three STRIPE_* keys of a Stripe test account into .env (see docs/booking-and-payments.md)
docker compose --profile stripe up -d   # PostgreSQL + Redis + `stripe listen`
pnpm --filter @repo/api db:migrate      # create the schema
pnpm db:seed                            # demo data
pnpm dev
```

What the seed writes and every other command are in [Development](docs/development.md); the variables of `.env` are in [Configuration](docs/configuration.md).

- the application — http://localhost:3000 (`/login`, `/register`, `/profile`)
- API — http://localhost:3001 (`/health` says whether it reaches Postgres and Redis)
- OpenAPI — http://localhost:3001/docs, on the live demo at <https://staydesk.dev/api/docs>

## Layout

```
apps/
  web/                    # Next.js 16, App Router, React 19
  api/                    # NestJS 11 on Express, Prisma 7 + PostgreSQL
packages/
  contracts/              # @repo/contracts — zod schemas of the API contract
  ui/                     # @repo/ui — design system: Tailwind 4 tokens + shadcn/ui
  eslint-config/          # @repo/eslint-config — shared ESLint configs (flat config)
  typescript-config/      # @repo/typescript-config — base tsconfigs
```

The applications never import each other: `web` talks to `api` over HTTP at the address from `API_ORIGIN`. The browser does not make that call itself — it goes to `/api` on the frontend's own origin, and a route handler there forwards it, which is what keeps the session a first-party cookie (see [Deployment](docs/deployment.md#deployment)). Shared frontend code goes to `@repo/ui`, which exports file by file — `import { Button } from "@repo/ui/components/button"`.

## Documentation

| Where                                                  | What                                                                       |
| ------------------------------------------------------ | -------------------------------------------------------------------------- |
| [Booking and payments](docs/booking-and-payments.md)   | How nights are held, paid for, refunded and paid out; leases; the waitlist |
| [The API](docs/api.md)                                 | The shared contract and every endpoint                                     |
| [Authentication and roles](docs/authentication.md)     | Sessions, rate limits, who may do what                                     |
| [Catalogue and lists](docs/catalogue.md)               | Filters, paging and caching; photos of listings; the map and its key       |
| [Notifications, push and email](docs/notifications.md) | The event stream and the two outboxes                                      |
| [The frontend](docs/frontend.md)                       | How the interface is built, every screen, the Lighthouse figures           |
| [Development](docs/development.md)                     | Commands, tests, the load test, CI, the demo data                          |
| [Configuration](docs/configuration.md)                 | Every environment variable                                                 |
| [Deployment](docs/deployment.md)                       | Vercel, Railway, Sentry, resetting the database before a release           |
| [Photo credits](docs/photo-credits.md)                 | Who took the pictures of the demo listings, and their licences             |
| [Glossary](docs/glossary.md)                           | The domain in plain words                                                  |
| [Roadmap](docs/plan.md)                                | The project phase by phase, with the decisions taken and refused           |

## License

[MIT](LICENSE)
