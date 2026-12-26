<img src="apps/web/app/icon.svg" alt="" width="56" height="56">

# StayDesk

[![CI](https://github.com/andrei-dyminski-apps/booking/actions/workflows/ci.yml/badge.svg)](https://github.com/andrei-dyminski-apps/booking/actions/workflows/ci.yml)

StayDesk (the repository is `booking`) is a stay-booking marketplace built as a Turborepo monorepo: a Next.js 16 frontend, a NestJS 11 API, PostgreSQL through Prisma 7, Redis behind BullMQ, and Stripe for the money. Guests hold nights and pay for them, hosts publish listings and are paid out, an admin deals with what the background jobs could not. One zod contract in `packages/contracts` is the single description of the API for both sides.

**Live demo: <https://staydesk.dev>** — the web on Vercel, the API with PostgreSQL and Redis on Railway. Sign in with one of the [demo logins](#try-it) and pay with a Stripe test card; the data is reset from time to time.

<img src="docs/images/double-booking.gif" alt="Two guests press &quot;Hold these dates&quot; for the same nights at the same moment: one is taken to payment, the other is told the nights are gone" width="100%">

Two guests press **Hold these dates** for the same nights at the same moment. One is taken to the payment form; the other is told the nights are no longer free, shown the calendar as it is now, and offered the waitlist. Which one wins is decided by the database, not by the browser (see [Concurrent booking](#concurrent-booking)).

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

The browser never talks to the API: it calls `/api` on the frontend's own origin and a route handler forwards the request, so the session stays a first-party cookie on every host, preview deployments included. Details are in [Deployment](#deployment) and in [apps/web/CLAUDE.md](apps/web/CLAUDE.md).

## Interesting decisions

- **A double booking is closed three times.** The create transaction locks the listing row (`SELECT ... FOR UPDATE`) so competing requests queue and the second gets an honest `409`; an `EXCLUDE` constraint over `daterange(from, to)` makes two overlapping active stays unwritable even for a buggy service; a BullMQ job releases an unpaid hold at its deadline, and a repeatable sweep catches the ones whose job a Redis restart dropped. [Concurrent booking](#concurrent-booking).
- **Webhooks are an inbox.** A delivery is verified over the raw body, written to `payment_events` and answered `200` at once; a worker handles it afterwards. Every handler is idempotent, every write to Stripe goes under an idempotency key, a failing event is retried with a growing pause and, after a fixed number of attempts, set aside and put in front of an admin instead of being retried for good. [Payments](#payments).
- **A hold is authorized, the stay is captured.** Charging at once turns a payment that lands on a lapsed hold into a full charge and a full refund, with Stripe keeping its fee on both. With manual capture a late payment is simply cancelled. Methods that cannot be authorized stay on immediate capture, and the code says which is which.
- **Money is whole cents, named by its unit.** Columns are `*_cents`, contract fields `*Cents`, and both sides parse them into a branded `Cents` type, so a dollar figure where cents are meant does not compile. Turning cents into a currency happens at one edge in the frontend.
- **Rules both sides read live in the contract.** `nightlyPrice`, `refundQuote` and `hostShare` are pure functions in `@repo/contracts`: the screen states a refund by the same function the API pays it by.
- **Sessions are hand-written and rotate.** argon2id, a JWT pair in httpOnly cookies scoped to different paths, refresh tokens burned on every use with reuse detection that revokes the whole family. [Authentication](#authentication).
- **Long work holds a lease, not a transaction.** Anything that calls Stripe runs under a per-booking lease the holder renews, so a slow provider never pins a database connection and a crashed worker cannot hold a stay for good. [Leases](#leases).

## Try it

The [live demo](https://staydesk.dev) and the local seed offer these demo accounts. All share the `DEMO_PASSWORD` configured for that environment (`password123` in `.env.example`).

| Account             | What it is for                                          |
| ------------------- | ------------------------------------------------------- |
| `guest@example.com` | Books stays; has finished stays waiting for a review    |
| `owner@example.com` | Hosts the harbour loft and has a conversation to answer |
| `admin@example.com` | Reads everything and works the money screens            |

Pay for a hold with the Stripe test card `4242 4242 4242 4242` (any future expiry, any CVC); the other test cards are in [Payments](#payments). To see the double-booking race yourself, sign in as two different users in two browsers, open the same listing and press **Hold these dates** for the same nights together.

When `DEMO_PASSWORD` is set on the frontend, the home page links to prefilled sign-in forms for all three demo accounts. After sign-in, the guest opens the catalogue, the host opens the dashboard, and the admin opens the payments screen.

## Requirements

- Node.js 26 (CI, Railway and Vercel run it too)
- pnpm 12 — any pnpm from 10 on switches to the exact version in the `packageManager` field by itself (`npm i -g pnpm`; Node 26 no longer bundles corepack)
- Docker (for the local PostgreSQL)

## Quick start

```sh
pnpm install
cp .env.example .env
# put the three STRIPE_* keys of a Stripe test account into .env (see Payments below)
docker compose --profile stripe up -d   # PostgreSQL + Redis + `stripe listen`
pnpm --filter @repo/api db:migrate      # create the schema
pnpm db:seed                            # demo data
pnpm dev
```

- the application — http://localhost:3000 (`/login`, `/register`, `/profile`)
- API — http://localhost:3001 (`/health` says whether it reaches Postgres and Redis)
- OpenAPI — http://localhost:3001/docs (not published when `NODE_ENV=production`)

### Demo data

`pnpm db:seed` replaces the demo data in one transaction. It creates the three [demo logins](#try-it) and additional accounts that share the same password. For example, `ines@example.com` hosts and has Trips of her own. Two accounts named Alex Morgan make it possible to try disambiguating name lookups.

The 60 active listings cover 41 cities across mainland Europe, from Porto and Madrid to Oulu, Athens and Kyiv. Istanbul listings are in European districts. The listings span multiple price ranges, capacities, time zones and cancellation policies. Some have upcoming bookings. Others keep an open calendar. Several have weekday rates, date overrides or a discounted non-refundable rate.

The guest and host accounts have upcoming and finished stays, reviews to read and write, conversations with read and unread messages, and waitlist entries. The catalogue has reviews with different ratings on the same listing. Cancelled and expired stays free their nights and include examples in the notification inbox. A retired Warsaw guesthouse is still visible in the guest's booking history.

Stay dates are relative to each run. The seed stores the price breakdown for every booking. Notifications stay in the app, and the seed makes no payment or delivery requests.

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

The applications never import each other: `web` talks to `api` over HTTP at the address from `API_ORIGIN`. The browser does not make that call itself — it goes to `/api` on the frontend's own origin, and a route handler there forwards it, which is what keeps the session a first-party cookie (see [Deployment](#deployment)). Shared frontend code goes to `@repo/ui`, which exports file by file — `import { Button } from "@repo/ui/components/button"`.

## API contract

The shape of requests and responses is described once — as zod schemas in `@repo/contracts`. The same schema yields:

- request body validation in Nest — through `nestjs-zod` and the global `ZodValidationPipe`;
- types for both sides — `z.infer`;
- form validation in the browser — through **react-hook-form**, on the field as it is left, before the request is sent;
- OpenAPI schemas at `/docs` — the documentation cannot drift away from the code.

```ts
// packages/contracts/src/booking.ts — the rule lives here
export const createBookingSchema = bookingSchema
  .omit({ id: true, createdAt: true })
  .refine((booking) => booking.from < booking.to, {
    error: "Check-out date must be later than check-in date",
    path: ["to"],
  });
```

```ts
// apps/api — a DTO on top of the schema, Nest validates on its own
export class CreateBookingDto extends createZodDto(createBookingSchema) {}

// apps/web — the same schema checks the form
const parsed = createBookingSchema.safeParse(raw);
```

The contract holds rules as well as shapes. `nightlyPrice` and `refundQuote` are pure functions of `@repo/contracts`, so the listing page quotes a stay and the cancellation dialog states a refund by the same functions the API charges and refunds by. Money crosses the wire as whole cents named by their unit (`amountCents`, `pricePerNightCents`), and both sides parse it into a branded `Cents` type, so a dollar figure where cents are meant does not compile.

Change the data format — change the schema; `pnpm check-types` shows what fell out of sync on both sides. Details on why this package is built while `@repo/ui` is not — in [packages/contracts/README.md](packages/contracts/README.md).

## Interface

`apps/web` is laid out by **Feature-Sliced Design**: routing stays in Next.js's `app/`, whose
files are one-line re-exports, and the code lives in `src/` as layers that import downwards
only (`_app → _pages → features → entities → shared`), each slice reached through its public
`index.ts`. New code starts in the page that uses it and moves down a layer only once a second
page does. [Steiger](https://github.com/feature-sliced/steiger) checks all of it inside
`pnpm lint` (see [Commands](#commands)); the layout is described in
[apps/web/README.md](apps/web/README.md).

The frontend is built on **Tailwind CSS 4** and **shadcn/ui** over Base UI primitives (preset `base-nova`, icons from `lucide-react`). Forms are **react-hook-form** with the contract schema as its resolver, submitting to a Server Action — everywhere except the login form, which stays a plain `action={...}` so that it works before React has hydrated. shadcn is a generator rather than a dependency: the components land in `packages/ui/src/components` as ordinary source files of this repository, so the design system is versioned and reviewed along with everything else.

```
packages/ui/
  components.json            # what the shadcn CLI writes and where
  src/
    components/              # the primitives generated so far: alert-dialog, badge,
                             #   button, card, dialog, empty, field, input, label,
                             #   select, separator, sheet, skeleton, sonner, textarea
    lib/utils.ts             # cn() — clsx + tailwind-merge
    styles/globals.css       # tokens, dark theme, @source directives for Tailwind
```

The tokens are the only place colours and radii are defined; `apps/web/src/_app/styles/globals.css` is a single `@import "@repo/ui/globals.css"`. Tailwind is run by the PostCSS pipeline of `apps/web` and scans the sources named by the `@source` directives — the package itself, and the `app/` and `src/` of `apps/web`. The frontend is named there rather than globbed as `apps/*`: that pattern would also drag `apps/api/src` into the scan.

The faces are the one thing the tokens do not own: `apps/web` loads them with `next/font` into `--app-font-sans` / `--app-font-mono`, and the token file maps those onto `--font-sans` / `--font-mono`. The names differ on purpose — a token defined as `var(--font-sans)` would reference itself, and would then hold only while the `next/font` class outranks the `@layer theme` rule Tailwind emits for it.

Primitives are generated when a screen needs one, not up front: `button`, `sonner`, the `card`, `field`, `input`, `label` and `separator` the auth forms of phase 2 asked for, the `textarea` and `alert-dialog` the owner's listing form and its confirmation needed, the `badge` that names the four states of a booking, the `dialog`, `select` and `sheet` the catalogue's filters, its ordering and the mobile navigation are drawn with, and the `empty` and `skeleton` every screen that can answer with nothing — or has yet to answer at all — shares.

A new primitive is added by the CLI from inside the package, never written by hand:

```sh
cd packages/ui && pnpm dlx shadcn@latest add dialog
pnpm lint:fix                          # from the root: the generator formats its own way
```

The import is per file — `@repo/ui/components/dialog`; inside the package the components reach each other through the `imports` map (`#components/button`, `#lib/utils`). The theme is switched by `next-themes` through a class on `<html>`.

### Screens

Routing belongs to Next.js and everything else to Feature-Sliced Design, so each file under `apps/web/app` is a one-line re-export of a slice in `apps/web/src/_pages` — the rules are in [`apps/web/CLAUDE.md`](apps/web/CLAUDE.md).

| Route                                     | What it is                                                                                                | Who sees it |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------- |
| `/`                                       | demo entry and tiles of the project's highlights, each linking to its section of `/readme`                | everyone    |
| `/readme`                                 | sections of this README: the architecture, the decisions and what the home page's tiles are about         | everyone    |
| `/listings`                               | the catalogue: filters in the URL, keyset pages, cached and tagged                                        | everyone    |
| `/listings/:id`                           | one listing, its calendar and the form that takes a hold or waits                                         | everyone    |
| `/bookings`                               | Trips and Hosting (`?side=HOST`), keyset pages                                                            | signed in   |
| `/bookings/:id`                           | one stay: the payment form for its guest's hold, the status polled until the webhook lands, cancelling    | its readers |
| `/waitlist`                               | the ranges a user waits for, and those waited for on their listings (`?side=HOST`); an admin's, every one | signed in   |
| `/guests/:id/reviews`                     | what hosts said about one guest, for the guest and their hosts                                            | signed in   |
| `/messages`                               | the caller's conversations, the most recent first                                                         | USER        |
| `/messages/:id`                           | one thread, paged back from its end, and the reply box                                                    | its 2 sides |
| `/notifications`                          | the caller's notifications, newest first, kept live by the stream                                         | signed in   |
| `/login`, `/register`, `/forgot-password` | sign in or request a sign-up link                                                                         | everyone    |
| `/profile`                                | the session as the API sees it, and "Sign out"                                                            | signed in   |
| `/dashboard`                              | the caller's own listings                                                                                 | USER        |
| `/dashboard/listings/new`, `…/:id`        | publishing, editing and retiring a listing                                                                | USER        |

Every screen sits inside one shell (`apps/web/src/_app/layout`): a sidebar from `xl` up, the same list in a sheet behind the menu button below it, and a header with the theme and the two calls to action a stranger has. The shell reads `/auth/me` once for all three, and `currentUser()` is memoized for the render so the page under it does not ask again. A route that reads the API has a `loading.tsx` skeleton beside it, `notFound()` has a screen of its own, and there are two error boundaries — one under the shell and one that replaces the document when the shell itself cannot render.

On the catalogue the filters are the URL. Every one of them lives behind a "Filters" modal — a plain `GET` form, so submitting it is the browser navigating to the search it spells rather than an action keeping state in step — the ordering beside it is a box over the same four links, and what is applied is spelled out as chips, each of them a link to the same search without that filter. The price of the compact toolbar is that asking a question of your own needs JavaScript: without it the catalogue still reads, and a chip still takes a filter off a search somebody sent.

The stays screen is the same toolbar over a different list, and the two share what they can: the boxes, the chips and the ordering box live in `src/shared/ui`, while what is being filtered — the labels, the links, the parse of `searchParams` — stays in the slice of each screen. A card there carries one more link than the catalogue's does: "Stays here" is the `listingId` filter, which is how a host or an admin reaches it without typing a uuid into a box. A user sees their stays in two halves — "Trips", the ones they took, and "Hosting", the ones taken against their listings — as two links over `?side=HOST`.

The three catalogue routes are the first cached reads in the application: `GET /listings`, one listing and its availability are public and identical for every visitor, so they are stored under their URL and tagged, and a mutation of a listing or a booking invalidates the tags it actually changed. Everything personal — the session, a visitor's stays, an owner's own listings — is read `no-store` and never tagged, because the Data Cache is keyed by URL and shared with whoever asks next.

### Performance

The home page and the catalogue of the live demo scored 100 in all four Lighthouse categories — performance, accessibility, best practices and SEO — on both of PageSpeed Insights' profiles. Performance is the median: five runs of the home page on 2026-12-22, and eight of the catalogue with its 60 demo listings on 2026-12-25, after a warm-up and without the runs in which PageSpeed's connections to the site timed out (reports for [the home page](https://pagespeed.web.dev/analysis/https-staydesk-dev/jzs2f8ed1h60l074njkvb9?form_factor=mobile) and [the catalogue](https://pagespeed.web.dev/analysis/https-staydesk-dev-listings/5upyu706jbk868ybwb4zhv?form_factor=mobile), Lighthouse 13.9.0):

| Page        | Profile                        | Performance | FCP   | LCP   | TBT   | CLS | Speed Index |
| ----------- | ------------------------------ | ----------- | ----- | ----- | ----- | --- | ----------- |
| `/`         | Mobile (Moto G Power, Slow 4G) | 100         | 0.9 s | 0.9 s | 60 ms | 0   | 1.0 s       |
| `/`         | Desktop                        | 100         | 0.2 s | 0.2 s | 40 ms | 0   | 0.4 s       |
| `/listings` | Mobile (Moto G Power, Slow 4G) | 100         | 0.9 s | 0.9 s | 30 ms | 0   | 1.2 s       |
| `/listings` | Desktop                        | 100         | 0.2 s | 0.7 s | 10 ms | 0   | 0.6 s       |

The live demo's catalogue without the static map, measured on PageSpeed on 2026-12-22, scored 94 on desktop with an LCP of 1.4 s, a TBT of 80 ms and a Speed Index of 1.4 s: the first of Google's raster tiles was its largest paint, behind the map's script. The static picture is one request of about 150 KB in place of some thirty of Google's, about 500 KB, and the page weighs 640 KB instead of 987 KB.

One mobile run of the catalogue in five scored 91 on 2026-12-22; none of the eight on 2026-12-25 went below 99. When the catalogue's data is slow to reach the server, Next.js sends the skeleton (`loading.tsx`) before the list, and PageSpeed's mobile simulation ties a largest paint that comes after the skeleton to the page's scripts: 3.2 s instead of 0.9 s.

Nothing on either was tuned for the score; it falls out of how the frontend is built:

- **The pages are HTML from the server.** Server Components render the home tiles and listing cards as markup. Client JavaScript handles the shell's theme switch, menu and session check, plus the catalogue's filter dialog, sort control and map. The catalogue's browser bundle also includes Zod for parsing API errors. A fresh cache entry lets the frontend serve catalogue data without a new request to the catalogue API.
- **Nothing is waiting to load.** The faces are the system ones (`packages/ui/src/styles/globals.css`), so no font file holds the first paint, and the home page has no images — the largest paint is text, drawn with the first byte of CSS. The catalogue's map is the exception: on a desktop it stands beside the list from the first render. With `GOOGLE_MAPS_SIGNING_SECRET` set it is a static picture in the server's HTML, asked for with `fetchpriority="high"` and drawn with no script of Google's, and the live map loads only when the visitor reaches for it; without one the first of Google's raster tiles is the largest paint, waiting on the map's script rather than on the page. On a phone the map waits behind the "Map" button, so the largest paint is text again.
- **Nothing moves.** The shell's size does not depend on the session, and whatever reads the API later has a skeleton of the same size, so the layout shift is 0. The catalogue's map is sized by the sticky toolbar's height, which an inline script measures before the first paint rather than after hydration, so the static picture centred in it stays where it was drawn.
- **Accessibility and SEO are the same work as the rest.** Labelled landmarks and sections, icons hidden from assistive technology, touch targets padded to size, metadata and JSON-LD on every public page, a sitemap.

These are lab numbers for two pages: PageSpeed has no field data for the site yet, and the signed-in screens score in the 90s (`docs/lighthouse-2026-11-17.md`, measured on the earlier domain).

## Endpoints

Every route below except `/`, `/health`, the four public `/auth/*` ones, the three reading routes
of the catalogue and a listing's reviews is behind the global `JwtAuthGuard` and answers `401` without a session.

| Method   | Path                               | What it does                                                                                                    |
| -------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/health`                          | readiness: `200` while Postgres and Redis answer, `503` naming which did not; public, logged only when failing  |
| `POST`   | `/auth/register`                   | request a sign-up link                                                                                          |
| `POST`   | `/auth/register/complete`          | choose a password and start a session using the emailed token                                                   |
| `POST`   | `/auth/password/reset/request`     | request a reset link                                                                                            |
| `POST`   | `/auth/password/reset/status`      | check whether a reset link is still usable                                                                      |
| `POST`   | `/auth/password/change`            | change the password and replace the caller's session                                                            |
| `POST`   | `/auth/password/reset/complete`    | replace the password and end old sessions using the emailed token                                               |
| `POST`   | `/auth/email/change/request`       | request a link to a new address with the current password                                                       |
| `POST`   | `/auth/email/change/complete`      | verify the new address and end old sessions using the emailed token                                             |
| `POST`   | `/auth/login`                      | log in; `401` — wrong email or password, `403` — the account is blocked                                         |
| `POST`   | `/auth/refresh`                    | rotate the token pair; `401` — missing, spent or forged token, cookies cleared                                  |
| `POST`   | `/auth/logout`                     | end the session, `204`; answers the same without one                                                            |
| `GET`    | `/auth/me`                         | the current user; `401` — no session, the user is gone or blocked                                               |
| `GET`    | `/listings`                        | the catalogue: filters (`ownerId` among them), an ordering and a cursor; public                                 |
| `GET`    | `/listings/mine`                   | the caller's own listings; USER only                                                                            |
| `GET`    | `/listings/:id`                    | a single listing with its approximate `location`, never the address; `404` if missing or retired; public        |
| `GET`    | `/listings/:id/availability`       | the nights already taken, for a `from`/`to` window; public                                                      |
| `GET`    | `/listings/:id/edit`               | private check-in address and its locks; owner or ADMIN; retired listings are ADMIN only; `no-store`             |
| `POST`   | `/listings`                        | create with its private check-in address, the owner taken from the session; USER only                           |
| `PATCH`  | `/listings/:id`                    | edit; owner or ADMIN, `403` otherwise; `400` moving without the address; `409` stale version or locked location |
| `DELETE` | `/listings/:id`                    | retire, `204`; out of the catalogue, booked stays keep their record                                             |
| `GET`    | `/bookings`                        | one page of the stays the caller may see: `side`, filters, an ordering and a cursor                             |
| `GET`    | `/bookings/stuck`                  | the stays whose owed refund or payout stopped retrying, by `kind` (`refund` or `payout`), a cursor; ADMIN only  |
| `GET`    | `/bookings/:id`                    | a single booking; the guest, the host or an admin; the check-in address to the guest once confirmed             |
| `POST`   | `/bookings`                        | a 15-minute hold, priced by the server; USER only, `403` — own listing, `409` — dates taken                     |
| `POST`   | `/bookings/:id/payment`            | opens (or answers again) the hold's PaymentIntent secret; its guest only, `409` — not awaiting payment          |
| `DELETE` | `/bookings/:id`                    | cancel, `204`; the guest, an admin, or the host with a `reason` (refunds in full, owes a fee); refund by a job  |
| `POST`   | `/bookings/:id/stuck/refund/retry` | hand a set-aside refund back and queue it, `204`; ADMIN only, `409` — not set aside                             |
| `POST`   | `/bookings/:id/stuck/payout/retry` | hand a set-aside payout back and queue it, `204`; ADMIN only, `409` — not set aside                             |
| `POST`   | `/payments/webhook`                | Stripe's deliveries: signature checked, recorded, `200` at once, handled by a worker; public                    |
| `GET`    | `/payment-events/failed`           | the webhook events the worker gave up on, newest first, a cursor; ADMIN only                                    |
| `POST`   | `/payment-events/:id/retry`        | hand a set-aside event back to the worker, `204`; ADMIN only, `409` — not set aside                             |
| `GET`    | `/refund-failures`                 | the refunds a guest's bank sent back, by `status` (`OPEN` or `RESOLVED`), a cursor; ADMIN only                  |
| `POST`   | `/refund-failures/:id/resolve`     | record how the money went back outside Stripe, `204`; ADMIN only, `409` — resolved already                      |
| `GET`    | `/payouts/account`                 | the caller's payout account as the row says it; USER only                                                       |
| `GET`    | `/payouts/account/countries`       | the countries Stripe lets the account be opened in, kept per process; USER only                                 |
| `POST`   | `/payouts/account`                 | opens the caller's account at Stripe in the country picked, once; USER only                                     |
| `POST`   | `/payouts/account/refresh`         | asks Stripe where an unfinished onboarding stands and writes it down; USER only                                 |
| `POST`   | `/payouts/account/session`         | a session for Stripe's embedded components; `409` before the account is opened; USER only                       |
| `POST`   | `/payouts/webhook`                 | Stripe's thin events about hosts' accounts, into the same inbox; public                                         |
| `GET`    | `/host-fees/mine`                  | the fees the caller owes for cancelling paid stays, what is owed, the last year's count; USER only              |
| `GET`    | `/host-fees`                       | the same for one host, by `hostId`; ADMIN only                                                                  |
| `POST`   | `/host-fees/:id/waive`             | waive what is still owed of a fee, with a `reason`, `204`; ADMIN only, `409` — waived or withheld in full       |
| `GET`    | `/waitlist`                        | the date ranges the caller waits for, check-in still ahead, earliest first; USER only                           |
| `POST`   | `/waitlist`                        | wait for held nights; `409` — the nights are free, `403` — own listing, own stay or a full list                 |
| `GET`    | `/waitlist/demand`                 | ranges waited for on the caller's listings — or every one, with who waits, for an admin; keyset pages           |
| `DELETE` | `/waitlist/:id`                    | leave, `204`; `404` — not the caller's, or already told the nights came free                                    |
| `GET`    | `/conversations`                   | every thread the caller is a side of, newest message first; `listingId`, a cursor; USER only                    |
| `POST`   | `/conversations`                   | a guest's message about a listing: opens the thread or continues it; USER only                                  |
| `GET`    | `/conversations/:id`               | one thread as the caller's side reads it; `404` for anybody but its two sides                                   |
| `GET`    | `/conversations/:id/messages`      | one page of the thread, the newest message first, a cursor                                                      |
| `POST`   | `/conversations/:id/messages`      | a reply from either side; a retired listing does not close the thread, a deleted account does (`409`)           |
| `POST`   | `/conversations/:id/read`          | the caller's side has seen the thread up to `upTo`, the newest message shown; `204`                             |
| `DELETE` | `/users/me`                        | erase the caller's own account with the password typed again, `204`; `403` — wrong password, `409` — open       |
| `GET`    | `/users`                           | one page of accounts: role, status, name and address filters, a cursor; ADMIN only                              |
| `GET`    | `/users/:id`                       | one account with its stay and listing counts; ADMIN only                                                        |
| `PATCH`  | `/users/:id`                       | block or unblock; ADMIN only, `403` on an admin's account                                                       |
| `GET`    | `/lookups/owners`                  | accounts with a listing on offer, by `q` — a part of the address or a whole id; ADMIN                           |
| `GET`    | `/lookups/hosts`                   | accounts a stay was taken against, retired listings included, by `q` — as `/lookups/owners`; ADMIN              |
| `GET`    | `/lookups/guests`                  | the guests of the caller's stays, by `q`; USER (their listings') or ADMIN                                       |
| `GET`    | `/lookups/listings`                | the listings of the caller's stays on `side`, retired included, by `q` — a part of the title                    |
| `GET`    | `/listings/:id/reviews`            | the guests' reviews of a listing, a page and a summary; `404` if retired; public                                |
| `GET`    | `/guests/:id/reviews`              | the hosts' reviews of a guest; the guest, a host they booked with or ADMIN, else `404`                          |
| `POST`   | `/bookings/:id/reviews`            | review a confirmed stay that is over; the guest or the owner, `409` — not yet or twice                          |
| `DELETE` | `/reviews/:id`                     | remove a review, `204`; ADMIN only                                                                              |
| `GET`    | `/notifications`                   | one page of the caller's notifications, newest first, with a cursor                                             |
| `GET`    | `/notifications/unread-count`      | how many of them are unread                                                                                     |
| `POST`   | `/notifications/:id/read`          | mark one read, answers the unread count; `404` — not one of the caller's                                        |
| `POST`   | `/notifications/read`              | mark all read, answers the unread count                                                                         |
| `GET`    | `/events`                          | the caller's event stream (Server-Sent Events): a `sync`, then whatever happens                                 |
| `GET`    | `/push/config`                     | the key a browser subscribes to push with, `null` while push is off; public                                     |
| `POST`   | `/push/subscriptions`              | subscribe the caller's browser, `204`; `409` — create a new subscription; `503` — push is off                   |
| `POST`   | `/push/subscriptions/status`       | check the caller's subscription (body: its `endpoint`)                                                          |
| `DELETE` | `/push/subscriptions`              | stop pushing to this browser (body: its `endpoint`), `204`                                                      |
| `GET`    | `/push/settings`                   | the account's push preferences: muted groups, quiet hours, hourly limit                                         |
| `PATCH`  | `/push/settings`                   | update the supplied preferences, `204`                                                                          |
| `POST`   | `/push/receipts`                   | the service worker's receipt of a push (`received` or `clicked`, by the delivery's id), `204`; public           |

The three lookups fill in the id filters of the admin's listings and of the stays: `q` is at
least three characters, matched anywhere in the name regardless of case — or, when it is a
whole uuid, only against the id. They are keyset-paged like the lists, in the order of the
names.

Reviews are two-sided and hang off a stay: once a `CONFIRMED` booking reaches its check-out
day, its guest may review the listing and the owner of the listing may review the guest —
one review of each kind per booking, a rating of 1 to 5 stars and a comment. Which half a
request writes follows from who sends it, so the body has no kind. The guest's half is
public, on the listing's page; the host's half is read only by the guest it is about, by
the hosts that guest has a live hold or a confirmed stay with (a cancelled or expired request does not count) and by an admin, who may also remove
either kind. Nothing on a review names its author: the kind says which side wrote it.

A conversation is one thread per guest and listing, and its host is whoever owns the listing.
Only a guest writes first; after that either side may reply. A thread carries the name of
each of its two people and the address of neither; a message says which side wrote it
(`GUEST` or `HOST`). Each side has its own read marker, so `unread` is per caller,
and an admin is not a side of any thread.

### Notifications and the event stream

The API tells an account about what concerns it: a host about a hold taken on their
listing, both sides of a stay about a cancellation (except whoever cancelled), and the
side of a finished stay a review is about. Each is a row in `notifications` first — the
record, paged at `GET /notifications` — and then an event on the account's live stream.

`GET /events` is that stream: Server-Sent Events over plain HTTP, one connection per
browser — one tab holds it and hands the events to the others — through the frontend's
proxy like every other request. Each `data` line is a value of
`serverEventSchema` in `@repo/contracts`; the first one of every connection is a `sync`
with the unread count, and every event after it carries the absolute count again, so a tab
that missed something is corrected by the next event rather than drifting. Each count comes
with a revision that only grows, so one that arrives late cannot overwrite a newer one. The API fans
events out through Redis pub/sub, so the instance that writes a notification does not
have to be the one holding the connection, and it closes each stream after five minutes so
the reconnect passes the guard again — a blocked account or a lapsed token does not keep a
stream open. The stream is one channel for everything the API pushes: the messages between
users are meant to arrive as new members of the same union, not as a second connection.

On the frontend a bell in the header shows the count and the latest notices, a new one is
announced with a toast, and `/notifications` is the whole feed.

### Push notifications and the installed app

The site is a Progressive Web App. The manifest makes it installable — "Install app" in the
"This device" section of `/profile` where the browser offers it, the Share sheet's "Add to
Home Screen" on an iPhone or an iPad — and a service worker (`apps/web/public/sw.js`) shows a
page of its own instead of the browser's error when a page load finds no network. It caches
nothing else: every page is personal or live.

The same section turns on Web Push for that browser. While it is on, every notice and every
message that is news to the account is also sent to it as a system notification, worded as
the bell words it and opening the page it is about — even with no tab open. The API keeps one
row per browser (`push_subscriptions`, at most ten per account, the oldest dropped first).
The same notices can also go out by email, through an outbox of their own — see
[Transactional email](#transactional-email).

A push is delivered at least once. The notice or the message writes a task into Postgres in
its own transaction (`push_tasks`, with the current subscription ids), and a relay
hands every due task to a BullMQ queue of its own (`push`) — again after its lease runs out if
Redis lost the job. The worker reads the notice or the message when it decides: one read in an
open tab meanwhile is not pushed. It then applies the account's own rules and fans the task
out into one delivery per browser from that snapshot that is still subscribed (`push_deliveries`). Before each attempt the worker checks
the current subscription, unread state and preferences again. The delivery keeps its receipt
across retries. Message pushes use the sender's current display name. The worker records
acceptance and permanent refusals and removes expired subscriptions. A `429` pauses new
requests to the same endpoint until `Retry-After`, a day at most, and does not count against
the hourly limit. The worker retries unavailable providers
after 15 s, 1 min, 4 min and 16 min before giving up. Nothing older
than a day is sent, including time the push service keeps it for an offline browser. The
service worker shows every push and keeps the newest visible message per thread. It posts a
receipt when a push arrives and when it is clicked (`POST /push/receipts`). The profile checks
that the browser's endpoint is registered to the signed-in account, and the signed-in shell
reconciles replacements made by the browser. The service worker can renew an existing
subscription without open tabs using its previous secret. Finished tasks and their deliveries are kept for
30 days. Successful sign-out, account deletion and switching accounts clear this browser's
subscription and visible notifications. The service worker can retire the endpoint at the
API after sign-out. The worker verifies the device account before showing private content.
Deleting the account removes all its subscriptions
from the API.
A different account needs a fresh browser subscription because the provider may still hold
pushes for the old endpoint. Only the push
services the browsers use are accepted as endpoints — the API posts to them, so an address of
the caller's choosing would be a request to a host of their choosing.

"Push notifications" on `/profile` holds the account's preferences, for all its browsers
(`GET`/`PATCH /push/settings`): the groups it is told about (bookings, payments, messages,
reviews, waitlist openings and, for an admin, the admin alerts), quiet hours on the clock of
the browser that last changed the quiet window, and how many distinct push tasks the API can
attempt in a rolling hour. Pushes held for quiet hours are reconsidered when the window ends
or changes. Devices
and retries of the same task share a slot in that hour. A retry outside that window needs a slot in the
current one. News suppressed by muting or the limit remains on the bell and in the inbox.

Push is optional: it needs a VAPID key pair (`VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY`, made by `pnpm --filter @repo/api push:keys`). The API checks that the keys
match at startup. With none of the three set
it is off and the profile page offers no switch.

### The waitlist

Nights somebody else holds can be waited for: the booking form offers "Notify me when free"
instead of a hold when the dates overlap what the calendar draws as taken. When a stay is
cancelled or a hold lapses unpaid, everybody waiting for nights that are now free as a whole
gets a `WAITLIST_AVAILABLE` notification at once, and their entry is taken off the list —
whoever books first takes the nights, through the same transaction as anybody else. The API
does not book on a waiter's behalf: a booking is a 15-minute hold that has to be paid, and
taken for somebody who is not looking it would lapse and block the nights for everybody.
An account waits for at most 20 ranges at a time, listed on `/waitlist`. The same page shows
a host the ranges waited for on their listings — the dates, not who waits: a waiter has
taken nothing from them yet — and an admin every range on the site with the waiter's name
(`GET /waitlist/demand`, paged, scoped by the session like `GET /bookings`).

Overlapping dates on the same listing are rejected; back-to-back bookings (check-out on the day the next guest checks in) are allowed.

### The catalogue

`GET /listings` is the one read of this API that is a search rather than a lookup, and
everything about it is in the query string, so a filtered catalogue is a link somebody can
send:

| Parameter                        | What it narrows                                              |
| -------------------------------- | ------------------------------------------------------------ |
| `city`                           | a part of the city's name, in any case                       |
| `country`                        | an ISO 3166-1 alpha-2 code, in any case                      |
| `from`, `to`                     | free for those nights — both or neither, check-out exclusive |
| `minPriceCents`, `maxPriceCents` | the nightly price, in whole cents like the column            |
| `guests`                         | listings that hold at least that many                        |
| `bounds`                         | a map area, `south,west,north,east` in degrees — see below   |
| `sort`                           | `newest` (the default), `oldest`, `priceAsc`, `priceDesc`    |
| `cursor`, `limit`                | the page: a cursor from the previous answer, at most 50 rows |

The answer is `{ items, nextCursor }`, and `nextCursor` is `null` on the last page.

- **`bounds` filters on the public point, not the address.** It is the box of the map on
  the catalogue's screen, and a listing is inside it when its approximate `location` is —
  the point that map draws, so the exact coordinates never decide what a box shows. A west
  edge east of the east edge is a box across the antimeridian, answered as both halves
  either side of it; a south edge above the north one is `MAP_BOUNDS_INVERTED`, anything
  that is not four numbers in range `MAP_BOUNDS_INVALID`. The two columns carry a b-tree
  index and no PostGIS: at this size a range on two floats is all a box needs.

- **The pages are keyset, not offset.** A listing published while somebody is paging shifts
  every offset after it — one row shown twice, another skipped. The cursor names the row a
  page ended on (the key its ordering sorts by, the `id` beside it and the `sort` itself,
  base64 and opaque) and the next page is everything that sorts after it. It does not have
  to still exist, which is why the comparison is written out instead of handed to Prisma's
  own `cursor` option: a listing retired between two pages would otherwise end the
  catalogue early. A cursor this API did not issue is a `400` rather than a silent first
  page.
- **A cursor names a place in one ordering and in no other**, so it travels with the `sort`
  it was issued under and handing it back under another is a `400` of its own. Changing
  what the catalogue is ordered by starts the pages again, which is what dropping the
  cursor does — a client that changes `sort` drops `cursor` with it.
- **The ordering, the cursor and the index are one decision.** Four values out of two keys,
  because the tiebreaker follows the direction of the key: `price ASC, id ASC` and
  `price DESC, id DESC` are exact reverses, so one btree read forwards and backwards
  answers both — two columns disagreeing about direction would need an index apiece. Hence
  two indexes rather than four (`created_at DESC, id DESC` and `price_per_night_cents, id`), both
  partial on `deleted_at IS NULL` — the condition every read of that table already carries,
  which keeps the retired rows out of the index that serves the catalogue. `@@index` can
  express neither the `WHERE` nor the direction, so they are raw-SQL migrations like the
  `EXCLUDE` constraint below.
- **The page starts with a seek, and that costs one redundant comparison.** `key > X OR
(key = X AND id > Y)` says exactly where the page begins, but Postgres cannot read a start
  position out of an `OR` — it would walk the index from the top and filter, so a page deep
  in the catalogue would cost what an offset costs. The `where` therefore also carries
  `key >= X`, which is implied by the `OR` and is the condition the index actually seeks
  on. A row comparison would say both at once; Prisma cannot spell one.
- **"Free for those nights" is the same predicate that refuses a booking.** The filter asks
  for listings with no stay that both holds its slot and overlaps the window, and both
  halves come from `BookingRepository`, so the catalogue and the transaction cannot
  disagree about what "taken" means. A lapsed hold holds nothing, whether or not the job
  that was to release it has run yet.
- **`GET /listings/:id/availability`** answers the same question for one listing and a
  window: the ranges already taken, whole rather than clipped to the window, so a calendar
  drawing its last day knows the nights continue. It decides nothing — `POST /bookings` is
  still refused, or not, inside the locking transaction.
- **The three reading routes are public.** A catalogue nobody may see before signing up is
  not a catalogue, and the frontend caches those answers in a store keyed by URL and shared
  between visitors, so a read that needed a session could not be cached at all. Nothing
  personal is in them.
- **The frontend caches them by what a write changes.** Each read carries a tag —
  the catalogue, one listing's row, its availability, its reviews — and the Server Action
  behind a write invalidates the tags it touched and nothing else: editing a listing
  refetches its row and the catalogue but no calendar, a booking its availability but not
  the row. A hold lapses with no request on the frontend's side, so the catalogue and the
  availability also expire after a minute, the interval of the sweep that releases holds.
- **A crawler reads the catalogue the way a person does.** The bare `/listings` is indexed
  and every search, ordering and cursor page is `noindex, follow`, so near-identical
  addresses do not compete with it; `sitemap.xml` names every listing with its `updatedAt`,
  since the pages past the first are not indexed. The catalogue carries an `ItemList` of the
  rows it drew as JSON-LD, a listing a `VacationRental` with its offer and rating, both a
  `BreadcrumbList`. Details are in "Metadata and structured data" of
  [apps/web/CLAUDE.md](apps/web/CLAUDE.md).

### The stays list

`GET /bookings` is the second search of this API, and it is paged for a reason the
catalogue does not have: one of its scopes has no ceiling on it. A user's trips stay small
by themselves, their hosting is bounded by their listings, and an admin's scope is every
stay on the site.

| Parameter         | What it narrows                                                      |
| ----------------- | -------------------------------------------------------------------- |
| `side`            | a user's half: `GUEST` (the default, their trips) or `HOST`; admin — |
| `status`          | one of `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`, `EXPIRED`        |
| `listingId`       | the stays taken against one listing                                  |
| `guestId`         | the stays one guest took                                             |
| `from`, `to`      | stays that overlap the window — both or neither, check-out exclusive |
| `sort`            | `newest` (the default), `oldest`, `checkInAsc`, `checkInDesc`        |
| `cursor`, `limit` | the page: a cursor from the previous answer, at most 50 rows         |

The answer is `{ items, nextCursor }`, the cursor is the same opaque keyset cursor the
catalogue issues, and it is refused the same way: one this API did not write, or one handed
back under another `sort`, is a `400` rather than a silent first page.

- **A filter narrows the scope; it never reaches around it.** What a caller may see is
  decided by their role inside the `where` — a user's own stays or the ones against their
  listings, as `side` picks, everything for an admin — and `guestId` is a filter on top of
  that rather than a way past it: on the guest's side it can only ever name themselves, and naming anybody else answers with
  the empty list it truthfully is. The repository `AND`s the scope with the filters instead
  of spreading them into one object, which is what makes that true of the one parameter
  that names the same column the scope does.
- **"Overlaps the window" is the predicate that refuses a booking.** `from`/`to` ask for the
  stays that touch those dates, which is the same half-open comparison the locking
  transaction makes — so the list and the rule behind it cannot disagree about what those
  dates mean.
- **Every status stays readable.** A cancelled or lapsed stay is a record its guest keeps,
  so nothing narrows these reads by status; `status` is a filter for whoever wants one, and
  the row says which of the four it is.
- **`status` reports the stored value, not the clock**, and for up to a minute those differ.
  A hold whose deadline has passed is released by a job and by the sweep behind it, so
  until one of them runs the row is still `PENDING_PAYMENT` — `?status=PENDING_PAYMENT`
  includes it and `?status=EXPIRED` does not. Its slot is already free either way: what
  the overlap check and the catalogue ask is "is this hold still holding", which reads
  `expires_at` rather than waiting for the write. The window is the sweep interval, one
  minute.
- **Four indexes, two per scope that has one** — `(created_at DESC, id DESC)` and
  `(from_date DESC, id DESC)`, each again behind `guest_id`. The tiebreaker follows the
  direction of the key, so one btree answers both directions, and none of them is partial:
  no predicate narrows this table the way `deleted_at IS NULL` narrows the listings, which
  is why they are declared on the model rather than in raw SQL. The owner's scope gets none
  of its own — it narrows by `listings.owner_id`, a column of another table — and what
  bounds it is that owner's listings rather than the site.

### Concurrent booking

`POST /bookings` creates the booking as a `PENDING_PAYMENT` hold with `expiresAt = now + 15
min` — the slot is taken while the guest pays (see Payments below). Three layers keep two guests from
taking the same nights:

1. **A locking transaction.** Creating a booking is an interactive transaction that begins
   with `SELECT ... FOR UPDATE` on the listing row, so competing requests for one listing
   serialise instead of racing; the second gets an honest `409`. `deleted_at` is read
   under that lock, and the transaction also flips this listing's lapsed holds to
   `EXPIRED` first, so a stale one neither blocks the slot nor trips the constraint below.
2. **An `EXCLUDE` constraint** (`btree_gist`, a raw-SQL migration) over
   `daterange(from, to)` for active bookings — even a bug in the service cannot write two
   overlapping active stays.
3. **A BullMQ job** (Redis) scheduled for `expiresAt` releases a still-unpaid hold, and a
   repeatable sweep once a minute releases the ones whose job never ran. Redis has no
   volume under it, so a restart drops every scheduled job — the sweep is what keeps that
   from turning into a slot nobody can book, and it is why scheduling a job is allowed to
   fail without failing the request that created the booking.

A booking that leaves the active set — cancelled or expired — frees its slot immediately
and keeps its row: a refund is recorded against it, so it goes on answering `GET /bookings/:id`
for the people who could read it before, with `status` saying what became of it. What is
refused afterwards is cancelling it a second time.

### Payments

Stripe, through a **PaymentIntent and Elements** — a payment form of the site's own rather
than a redirect to Checkout. The cycle:

1. **The server prices the stay.** The hold's `amountCents` is quoted inside the same locking
   transaction that takes the nights, by `nightlyPrice` from `@repo/contracts` — the rule the
   listing page quoted the guest by — and stored on the booking. Nothing about money is
   ever read from a request.
2. **The guest pays on `/bookings/:id`.** The payment form asks `POST /bookings/:id/payment`
   from the browser, which opens the hold's PaymentIntent under an idempotency key named
   after the booking — a reload is handed the same one — and Stripe Elements confirms it in
   the browser. Card details go to Stripe and never through this site.
3. **The webhook confirms the stay.** `payment_intent.amount_capturable_updated` — or
   `payment_intent.succeeded` for a method taken at once — reaches
   `POST /payments/webhook`, whose signature is checked over the raw body, and only then
   does the hold become `CONFIRMED`. A card only authorizes the payment: the API takes the
   money when it confirms the hold, and lets the authorization go at no cost when the hold
   has lapsed or been cancelled in between, instead of charging and refunding it. The
   browser's own "success" only starts a poll (TanStack Query, `refetchInterval`) that
   waits for the status to move.
4. **Through an inbox.** The webhook records the event in `payment_events` and answers
   `200` at once; a BullMQ worker handles it afterwards and retries it on a failure, and a
   sweep re-queues what a lost job left. Stripe delivers at least once, so an event already
   recorded is not handled again, and each step is idempotent by itself. An event that keeps
   failing is set aside after 24 runs and every admin is notified, rather than being retried
   for good.

What else moves money:

- **Cancelling a paid stay refunds it, right after it is cancelled** — by the cancellation
  policy the host chose for the listing and the booking copied when it was taken:
  `FLEXIBLE` (in full up to 48 hours before check-in), `MODERATE` (5 days), `LIMITED` (in
  full up to 14 days, half up to 7), `FIRM` (in full up to 30 days, half up to 7) or
  `NON_REFUNDABLE`. Every policy but the last also refunds in full within 24 hours of
  booking while check-in is more than 7 days away (`refundQuote` and `CANCELLATION_TERMS` in
  `@repo/contracts`, the rule the pages state). An admin's cancellation refunds in full. Nobody may cancel a stay
  once its moment of check-in has come — the check-in day at the listing's check-in time, in
  the listing's own time zone, both copied onto the booking when it is taken. The
  cancellation answers at once and writes what it owes on the booking (`refundOwedCents`); a
  job sends the refund, and a sweep of its own sends any refund Stripe refused until it
  goes through. A refund the guest's bank sends back is kept on record (`refund_failures`)
  and every admin is notified, to issue it again.
- **A hold that lapses or is cancelled withdraws its PaymentIntent.** A payment that
  completes anyway, in the moment before the withdrawal, reaches the webhook for nights that
  are no longer the guest's and is refunded in full automatically.

- **Hosts are paid by Stripe Connect, after the stay begins.** The guest pays the site;
  `PAYOUT_DELAY_HOURS` (24) after check-in the host's share — what is left after refunds,
  less `PLATFORM_FEE_BPS` (1500 basis points, 15%), both in `@repo/contracts` — is transferred to their
  connected account, funded by the guest's own charge. A host sets payouts up on
  `/dashboard/payouts` (Stripe's embedded onboarding); until then their listings take
  bookings as usual and the payouts wait, going out as soon as Stripe reports the account
  ready. A job per stay pays it when it falls due, and an hourly sweep pays whatever the
  jobs missed.
- **A refund from Stripe's dashboard and a dispute reach the stay.** A full refund of a
  confirmed stay cancels it and frees its nights; a partial one tells the guest. A refund
  after the payout takes the host's share of it back by a transfer reversal. A dispute holds
  the payout until it is decided; a lost one takes back a payout already sent.

Connect has to be switched on for the account once: Dashboard → Connect, the platform
profile, and accepting responsibility for losses — the platform carries them for its
recipients. Without it, opening a host's account answers `502`.

Locally, `stripe listen` runs as the `stripe` service of `docker-compose.yml` (behind the
`stripe` profile) and forwards the events to the API on the host. Its signing secret is
printed when it starts — `docker compose --profile stripe logs stripe`, the `whsec_…`
line — and goes into `STRIPE_PAYMENT_WEBHOOK_SECRET`.

Test cards, with any future expiry date, any CVC and any postcode:

| Card number           | What it does                                  |
| --------------------- | --------------------------------------------- |
| `4242 4242 4242 4242` | is authorized straight away, the API takes it |
| `4000 0025 0000 3155` | asks for 3-D Secure, then is authorized       |
| `4000 0000 0000 9995` | is declined (insufficient funds)              |
| `4000 0000 0000 0002` | is declined (generic decline)                 |

### Leases

Cancelling a stay, refunding it and paying its host all call Stripe, and none of them runs
inside a transaction that locks the booking: a lock held across a provider call pins a pool
connection per caller for as long as Stripe takes, and a worker that dies mid-call takes the
lock with it only when its connection finally drops. Each of them holds a lease instead — a
column of the booking row saying until when it is taken (`whileLeased` in
`apps/api/src/booking/infrastructure/booking-lease.ts`):

- **Two leases per stay, one per kind of work.** `cancelling_until` is taken by a
  cancellation, an early end, an admin's partial refund, the refund job and the payment
  webhooks, so a webhook reporting a refund waits instead of reading the stay half way;
  `settling_until` by the payout of the host's share. A cancellation lease lasts 60 s, a
  settlement lease 30 s.
- **The clock is the database's.** The deadline is `now()` in Postgres, so instances whose
  clocks drift apart still agree on it, and the deadline itself is the token: a release or a
  renewal only touches the row while it still holds the value this run wrote.
- **The holder renews it every third of its term**, so only a run that died or froze loses
  it. Taking a busy lease is retried with a doubling pause and then given up: a cancellation
  answers `409` `BOOKING_BUSY` within the three seconds that keep it inside the frontend's
  ten, while a job or a webhook delivery comes again later.
- **A lost lease is survivable.** It is logged, and the writes under it are conditional and
  every call to Stripe goes under an idempotency key, so a second run that took over repeats
  nothing that already happened.

Push tasks and deliveries are claimed the same way, by a `leased_until` column the relay sets
before handing them to the queue.

## Authentication

Implemented by hand rather than taken from Auth.js or Clerk — the parts an interview asks about are exactly the ones a library hides.

- **Passwords** are hashed with **argon2id**. A wrong password and an unknown address produce the same `401` with the same message — and take the same time to produce it: an unknown address is verified against a throwaway hash rather than answered early, because a reply that arrives in 2 ms instead of 30 names a registered user just as plainly as a different message would.
- **A pair of JWTs.** The access token is short-lived (`JWT_ACCESS_TTL`, 15 minutes by default) and nothing can revoke it before it expires — hence its lifetime. The refresh token is long-lived and revocable: it has a row in `refresh_tokens`.
- **Cookies only, never a response body.** Both tokens leave as `httpOnly` cookies, so an XSS on the frontend can act as the user but cannot carry the session away; `localStorage` never sees them. `access_token` is scoped to `/`, `refresh_token` to `/auth` — a request to `/bookings` does not carry the credential that mints new sessions. `SameSite` is `lax`, which is the CSRF defence: a cross-site POST carries no `lax` cookie.
- **The browser holds the frontend's copy of that pair, not the API's.** The API answers the frontend's proxy, which drops those `Set-Cookie` headers and re-issues the same two tokens for its own origin, translating the scopes (`/` and `/api/auth`). So the session is first-party wherever the two services are deployed, `Max-Age` still comes from `JWT_*_TTL`, and `AUTH_COOKIE_DOMAIN` matters only to a browser poking at `/docs`.
- **Rotation with reuse detection.** Every `/auth/refresh` burns the token it was given and issues the next one in the same family. Only the SHA-256 of a token is stored: a leaked table yields nothing usable, and unlike a salted password hash a digest can be looked up by equality. A token that comes back after it was already burned means a copy of it exists somewhere else — and since the two copies are indistinguishable, the whole family is revoked and the real user logs in again.
- **The guard is global.** `JwtAuthGuard` is registered through `APP_GUARD`, so a new endpoint is closed until someone marks it `@Public()`. Open routes include the catalogue reads, sign-up, sign-in, refresh, logout, and flows that use emailed one-time links.
- **Rate limiting.** `ThrottlerGuard` is registered before `JwtAuthGuard` — the limiter has to answer `429` before anything hashes a password, because argon2 spends 64 MB per attempt and an unauthenticated flood of `/auth/login` would otherwise be a flood of that. The default ceiling is 120 requests a minute per address on each route — the limiter keys a bucket by the handler and the address, so every route is counted apart; `/auth/register` and `/auth/login`, the two endpoints that answer a guess, allow 10. The three public reads of the catalogue go the other way and allow 600: the frontend caches them, so what reaches the API is a cache miss arriving from that server's single address rather than from a visitor's — and a `X-Forwarded-For` that would split the bucket back apart would split the shared cache entry with it. The key is the client address, so `TRUST_PROXY` has to match the deployment — behind an unaccounted proxy every client shares one bucket.
- The `registerSchema` and `loginSchema` rules live in `@repo/contracts` like every other contract rule, so the browser and the server validate a sign-up form with the same code.

The secrets have no fallback in the code: an unset `JWT_ACCESS_SECRET` stops the process at boot instead of shipping a key that is in a public repository. `.env.example` carries development values — replace them anywhere else, `openssl rand -hex 32` generates one.

### The same session on the frontend

The two cookie scopes are what shape the browser half of it, so it is worth reading them together: the access token is scoped to `/` and the refresh token to `/auth` on the API's host. The Next.js server therefore receives a visitor's access token and never their refresh token.

- **`apps/web/proxy.ts`** (Next.js 16 renamed `middleware.ts` to that) guards `/profile`, `/bookings`, `/messages`, `/dashboard`, `/admin` and `/guests`, and answers one question — is there an access cookie. It cannot answer more: the cookie is httpOnly and only the API holds the secret that would verify it, so this only spares the server a render nobody could see. The page behind it reads `/auth/me` anyway and copes with a `401` of its own.
- **A server render reads the API as the visitor.** `credentials: "include"` is a rule for browsers and does nothing in Node, so the transport copies the access cookie out of the request Next.js is answering. It does that for uncached reads only: the answer to a cached one goes into the Data Cache under its URL and is then served to whoever asks next.
- **An expired access token is not a signed-out user.** The browser drops that cookie after fifteen minutes while the refresh token lives a week, so the login page spends one `/auth/refresh` before it shows a form and sends the visitor on where they were going. It has to happen there: the refresh cookie's path means it is attached to a request that leaves the browser for the API and to nothing that leaves the Next.js server — neither the proxy nor a render can perform that trade.
- **The forms post straight to the API**, not through a server action that would have to re-issue both cookies with attributes copied from the backend, and they validate with `loginSchema` / `registerSchema` — the same schemas that refuse the request on the other side, so a message reads the same wherever it was produced.

## Roles

Authorization is two checks, and they are deliberately not the same check.

- **The role check** is `RolesGuard`, registered globally right after `JwtAuthGuard` so that it reads the user that one put on the request. It answers "may this kind of user call this endpoint at all" from the access token alone — no query, no row — which is why it fits a guard. `@Roles(Role.USER)` is what turns it on; a route without the decorator is open to every signed-in role.
- **The ownership check** lives in the service, next to the read, because it cannot be answered before the row is there: whether _this_ listing belongs to _this_ owner is a property of the row, and a guard that decided it would have to fetch the row the handler is about to fetch anyway. A `403` from the guard means "not your kind of endpoint", a `403` from the service means "not your row".

There are two roles, `USER` and `ADMIN`. Being a host is not one of them: whoever owns a listing hosts it, and whoever booked a stay is its guest, so one account is a guest of some stays and the host of others — the way a marketplace of this kind works, where a guest becoming a host keeps their history and their reviews. An account cannot book its own listing (`403`), and any user may publish one.

The guard is membership of a set, not a hierarchy: an ADMIN does not pass an `@Roles(Role.USER)` check by being senior to a user. A route admins may use names `ADMIN` itself, so what each role can reach is readable where the route is written rather than hidden in a comparison inside the guard — and `@Roles(Role.USER)` on "create a booking" keeps meaning what it says instead of quietly admitting the role above it. The one place a hierarchy exists is the ownership check, where an admin passes without owning anything, and that is a rule about rows.

|                         | USER, as a guest      | USER, as a host        | ADMIN             |
| ----------------------- | --------------------- | ---------------------- | ----------------- |
| read the catalogue      | ✅                    | ✅                     | ✅                |
| create a listing        | ✅                    | ✅                     | —                 |
| edit / delete a listing | —                     | their own              | any               |
| create a booking        | not their own listing | —                      | —                 |
| read bookings           | their own             | against their listings | all               |
| cancel a booking        | their own             | —                      | any               |
| review a finished stay  | the place             | the guest              | —                 |
| read guest reviews      | their own             | of guests who booked   | all               |
| remove a review         | —                     | —                      | any               |
| manage users            | —                     | —                      | any but their own |
| delete an account       | their own             | their own              | their own         |

Reading and writing are separate rules over the same row: an owner sees the stays booked against their listing and cannot cancel one out from under a guest. `GET /bookings` narrows by the caller inside the `where` rather than through a query parameter that could widen it — `side` only picks which of a user's two scopes it is — so the query cannot return a row the caller may not see.

Whether a refusal is a `403` or a `404` follows from what the caller could have found anyway. A listing that belongs to another owner answers `403` — the catalogue is readable by everyone signed in, so "exists, but not yours" says nothing new. A booking answers `404`, because nothing lets a stranger list bookings and a `403` would be the one way to learn that an id exists. The `403` on cancelling is the exception that proves it: it goes to the owner of the listing, who may already read that booking, and refuses them the second right rather than the first.

Registration always writes a `USER` — the only safe default for a public endpoint, and the whole of what a guest or a host needs. The API changes no role: an `ADMIN` account is made outside it — the seed sets it for the demo admin, anything else is a write to `users.role` in the database. Such a write reaches a signed-in session only at its next refresh, within `JWT_ACCESS_TTL`: the access token carries the role it was issued with, and nothing reads the row per request. So a route that moves money or cannot be undone does not take the token's word — waiving a host fee and blocking an account read the caller's row and answer `403` once it is no longer an active admin's.

An admin manages accounts instead of deleting them. **Blocking** stamps `users.blocked_at` and deletes every refresh token of the account in the same transaction, so no session can be refreshed; login answers `403` once the password is right, `/auth/me` answers `401`, and the access token left in a browser lapses within `JWT_ACCESS_TTL`. Only a `USER` account can be blocked — an admin's cannot, the caller's own included, so no admin can shut another out.

**Deleting an account** is its owner's alone, from the end of `/profile`, with the password typed again (`DELETE /users/me`). It erases the person, not the history: the name becomes "Deleted user", the address one at `.invalid` that receives no mail (the real one is free to register again), the password one nothing matches; every session, notification, push subscription, push preference, push task and waitlist entry goes, and the listings are retired. The stays, payments, refunds, payouts, fees, reviews and threads stay — they are the other party's history and the money's record too — and read as written by "Deleted user"; a thread with a deleted account stays to read and takes no new message. The Stripe connected account is not closed by the application; its id stays on the row. It is refused (`409`) while something is still open — a stay held or not yet over, an open dispute, a refund not settled, a host's share no payout account can receive, or a host fee still owed — the refusal naming every one, and for the site's last admin. A share a payout can still reach holds nothing back: it is paid to the connected account after the erasure.

The admin's screens are `/admin` (every listing on offer, each editable and retirable through the owner's own form) and `/admin/users` (the accounts, filtered in the URL like the stays). Each account has a page of its own, `/admin/users/[id]`, where a user's account is blocked, with links to its stays and its listings.

## Shared configuration

Every package, `apps/api` included, inherits its configuration from `packages/*` — only what is genuinely package-specific is declared locally.

| Preset                                       | Used by                                                |
| -------------------------------------------- | ------------------------------------------------------ |
| `@repo/typescript-config/base.json`          | the base for the rest                                  |
| `@repo/typescript-config/nextjs.json`        | `apps/web`                                             |
| `@repo/typescript-config/nest.json`          | `apps/api`                                             |
| `@repo/typescript-config/react-library.json` | `packages/ui`                                          |
| `@repo/eslint-config/base`                   | the base for the rest, directly — `packages/contracts` |
| `@repo/eslint-config/next-js`                | `apps/web`                                             |
| `@repo/eslint-config/nest-js`                | `apps/api`                                             |
| `@repo/eslint-config/react-internal`         | `packages/ui`                                          |

Hence the rules shared across the repository: TypeScript in strict mode with `noUncheckedIndexedAccess`, ESLint with `--max-warnings 0`, Prettier with a single config in the root (`.prettierrc`) — which is also wired into ESLint through `eslint-plugin-prettier`, so formatting is both checked and fixed by the linter. A rule everyone needs goes into the shared preset, not into a single package.

The `nest.json` preset adds what Nest cannot work without: decorators with metadata (`experimentalDecorators`, `emitDecoratorMetadata`), a CommonJS environment and `outDir`. The `nest-js` preset enables type-aware linting (`recommendedTypeChecked`) and the node/jest globals.

## Environment variables

All settings live in a single `.env` in the repository root — there are no per-app `.env` files inside `apps/*`.

| Variable                                      | What it sets                                                                 | Default                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `NODE_ENV`                                    | `production`: no Swagger, `Secure` cookies, JSON logs (not `pino-pretty`)    | unset, set by the runtime                                       |
| `WEB_PORT`                                    | Next port (`apps/web`)                                                       | `3000`                                                          |
| `API_PORT`                                    | Nest port (`apps/api`)                                                       | `3001`                                                          |
| `API_HOST`                                    | the interface Nest listens on                                                | `0.0.0.0`                                                       |
| `API_ORIGIN`                                  | API address the Next.js server forwards to (server-side only)                | required, no fallback                                           |
| `NEXT_PUBLIC_SENTRY_DSN`                      | Browser and Next.js server DSN for `booking-web`, set at build time          | unset, monitoring off                                           |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT`              | Sentry environment for web, set at build time                                | `NODE_ENV`                                                      |
| `SENTRY_DSN`                                  | Runtime DSN for `booking-api`                                                | unset, monitoring off                                           |
| `SENTRY_ENVIRONMENT`                          | Sentry environment for the API                                               | `NODE_ENV`                                                      |
| `SENTRY_RELEASE`                              | Optional release override for builds and the API runtime                     | deployment Git SHA when available                               |
| `SENTRY_AUTH_TOKEN`                           | Build secret with access to upload source maps                               | unset, upload disabled                                          |
| `MAIL_SMTP_URL`                               | Local Mailpit SMTP URL. Unset on Railway.                                    | `smtp://localhost:1025`                                         |
| `MAIL_FROM`                                   | Sender address on the domain verified by Resend                              | `staydesk@mail.staydesk.dev`                                    |
| `MAIL_REPLY_DOMAIN`                           | Domain configured to receive thread replies                                  | `mail.staydesk.dev`                                             |
| `MAIL_SNAPSHOT_SECRET`                        | Stable secret that encrypts pending delivery requests                        | `JWT_REFRESH_SECRET`                                            |
| `RESEND_API_KEY`                              | Resend API key with send, inbound read and suppression read access           | production secret                                               |
| `RESEND_WEBHOOK_SECRET`                       | Signing secret for the mail webhook endpoint                                 | production secret                                               |
| `VAPID_SUBJECT`                               | Contact address the push services are given (`mailto:` or `https:`)          | unset: push off                                                 |
| `VAPID_PUBLIC_KEY`                            | Public VAPID key browsers subscribe to push with (`push:keys` makes a pair)  | unset: push off                                                 |
| `VAPID_PRIVATE_KEY`                           | Private VAPID key every push is signed with — all three or none              | unset: push off                                                 |
| `WEB_ORIGIN`                                  | origin(s) for CORS in Nest, several — comma-separated                        | `http://localhost:3000`                                         |
| `SITE_ORIGIN`                                 | the frontend's public address: canonical links, `og:url`, JSON-LD            | `VERCEL_PROJECT_PRODUCTION_URL`, else `localhost`               |
| `DEMO_PASSWORD`                               | Public demo account password for the seed and the frontend sign-in form      | Required for the seed, optional for the frontend                |
| `POSTGRES_USER`                               | user inside the Postgres container                                           | `booking`                                                       |
| `POSTGRES_PASSWORD`                           | password inside the Postgres container                                       | `booking`                                                       |
| `POSTGRES_DB`                                 | database name inside the Postgres container                                  | `booking`                                                       |
| `POSTGRES_PORT`                               | host port the Postgres container publishes                                   | `5432`                                                          |
| `DATABASE_URL`                                | PostgreSQL connection string for the application                             | see `.env.example`                                              |
| `REDIS_PORT`                                  | host port the Redis container publishes                                      | `6379`                                                          |
| `REDIS_URL`                                   | Redis for the hold-expiry queue and the event stream's pub/sub               | see `.env.example`                                              |
| `JWT_ACCESS_SECRET`                           | signing key of the access token                                              | required, no fallback                                           |
| `JWT_REFRESH_SECRET`                          | signing key of the refresh token — a different one on purpose                | required, no fallback                                           |
| `JWT_ACCESS_TTL`                              | access token lifetime, seconds (also the cookie Max-Age)                     | `900`                                                           |
| `JWT_REFRESH_TTL`                             | refresh token lifetime, seconds                                              | `604800`                                                        |
| `AUTH_COOKIE_DOMAIN`                          | Domain of the auth cookies; empty means the host that set them               | empty                                                           |
| `TRUST_PROXY`                                 | trusted `X-Forwarded-For` entries — the rate limiter's key                   | `0`                                                             |
| `STRIPE_SECRET_KEY`                           | Stripe secret key (`sk_test_…`); the API opens, cancels and refunds payments | required, no fallback                                           |
| `STRIPE_PAYMENT_WEBHOOK_SECRET`               | signs the webhook deliveries; `stripe listen` prints it locally              | required, no fallback                                           |
| `STRIPE_PAYOUT_WEBHOOK_SECRET`                | signs the deliveries about hosts' payout accounts (a separate destination)   | `STRIPE_PAYMENT_WEBHOOK_SECRET`; required in production         |
| `STRIPE_SITE`                                 | this deployment's name on its payments; another site's are left alone        | `local`; required in production                                 |
| `STRIPE_PUBLISHABLE_KEY`                      | Stripe.js key, read by the frontend server and handed to the form            | required, no fallback                                           |
| `GOOGLE_MAPS_API_KEY`                         | browser key for the maps, read by the frontend server and handed to them     | empty: no maps, text in their place                             |
| `GOOGLE_MAPS_MAP_ID`                          | Map ID (JavaScript, vector): catalogue price markers, the form's pin         | empty: price buttons in map overlays, a classic pin in the form |
| `GOOGLE_MAPS_SIGNING_SECRET`                  | Maps Static API signing secret: the catalogue's static map, server only      | empty: no static map, the live map loads at once                |
| `STRIPE_STAND_IN_URL`                         | the API sends every Stripe call to this local stand-in instead of Stripe     | empty; refused in production                                    |
| `DATA_CACHE_IN_MEMORY`                        | `true`: the frontend's Data Cache lives in the process, not `.next/cache`    | empty                                                           |
| `E2E_TARGET`                                  | the browser suite's target: `hermetic`, `stripe` (Stripe real) or `live`     | `hermetic`; set by `pnpm test:browser:stripe` / `:live`         |
| `E2E_LIVE_GUEST_EMAIL`, `E2E_LIVE_HOST_EMAIL` | verified inboxes of replacement live suite accounts                          | empty, defaults to the existing dedicated accounts              |
| `E2E_LIVE_PASSWORD`                           | password of the browser suite's two accounts on the live demo                | empty; a repository secret, and the same on the Railway API     |
| `VERCEL_ENV`                                  | set by Vercel; `preview` lets its toolbar through the frontend's CSP         | empty, set by the platform                                      |
| `VERCEL_PROJECT_PRODUCTION_URL`               | set by Vercel; the production domain `SITE_ORIGIN` falls back to             | empty, set by the platform                                      |

The root scripts start turbo through `node --env-file-if-exists=.env`, so the variables reach the environment of both tasks. The same `.env` is read by `docker compose` — it sits next to `docker-compose.yml`, so `POSTGRES_*` and `REDIS_PORT` are substituted into the services without extra flags; compose declares defaults for them, so the database comes up even without a `.env`.

`POSTGRES_*` and `DATABASE_URL` describe the same connection from two sides — Compose cannot assemble a URL from parts. Change the user, the password, the database name or `POSTGRES_PORT` and you have to update both places, otherwise the container comes up one way and the application arrives another; `REDIS_PORT` and `REDIS_URL` are the same pair. Only the host side of a published port is a variable — inside the container the images listen on 5432 and 6379 as they always did. The API compares the two sides at boot (`apps/api/src/common/env-consistency.ts`) and refuses to start while they disagree, naming both values — a mismatch is otherwise a refused connection with nothing pointing at its cause. The check runs only where the `POSTGRES_*` parts are set, so a deployment that supplies a ready `DATABASE_URL` and nothing else is unaffected. It does not check that the URL reaches anything: the credentials of an already created database are fixed at the first initialization of the volume, so after a change you still need `docker compose down -v`.

A new variable has to be added in three places: `.env.example`, `globalEnv` in `turbo.json` and the table above. Without the `globalEnv` entry turbo will not account for it when computing the cache hash, and ESLint will report `turbo/no-undeclared-env-vars`. A variable the CI runner sets itself (`CI`, `GITHUB_ACTIONS`) goes into the task's `passThroughEnv` instead, and one the browser suite's global setup writes for its workers (`E2E_LIVE_STOPPED`, `E2E_LIVE_GUEST_JOINED` and `E2E_LIVE_READY`) is listed nowhere — neither is configuration.

`API_ORIGIN` is read on the server and on demand (`apps/web/src/shared/config/api-url.ts`). It is deliberately not a `NEXT_PUBLIC_` variable: the browser has no use for the address, because everything it sends reaches the API through the frontend's own `/api` proxy. So it is not inlined into the bundle, changing it is a restart rather than a rebuild, and a pipeline that passes it only to the runtime container is right. There is still no fallback — an unset value fails the request with its own name in the message rather than walking to `localhost`.

A trailing slash in the value is cut by `api-url.ts`, so `http://localhost:3001` and `http://localhost:3001/` behave the same.

`TRUST_PROXY` is the number of `X-Forwarded-For` entries the API may believe, and Express counts them from the right. That makes it the number of proxies that actually **append** to the header, not the number of hops a request makes — and the frontend proxy is not one of them, because it forwards the header exactly as it received it. What appends an entry is the proxy in front of the API, which sees the frontend server as an ordinary client. Locally there is none, hence `0`; on Railway there is one, and reaching past it to the address Vercel wrote takes `2`.

Never set it higher than the truth. One entry too many and `req.ip` stops being the client address and becomes a field the client fills in — with `TRUST_PROXY=1` and nothing actually appending, `curl -H 'X-Forwarded-For: 9.9.9.9'` picks its own bucket and the limit on `/auth/login` never fires.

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

`pnpm dev` first runs `docker compose up -d` (Postgres, Redis, Mailpit — the `stripe` profile stays opt-in, and Ctrl+C leaves the containers running; `docker compose down` stops them), then `turbo watch dev`, so it is dependency-aware: edit a schema in `packages/contracts` and turbo rebuilds it and restarts `apps/api`, while `apps/web` picks the change up with its own watcher.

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
```

`pnpm test` covers both applications, with a runner each: **Jest** in `apps/api`, where the specs run a service against fakes of its repositories through Nest's testing module, and **Vitest** in `apps/web` and in `packages/contracts` — the latter for `nightlyPrice` and `refundQuote`, the rules a night of a stay is priced by and a cancellation refunds by on both sides of the wire. What has a spec on the frontend is deliberately narrow — a parser whose input somebody else writes, which today means `?next=` after signing in ([`next-path.ts`](apps/web/src/shared/lib/next-path/next-path.ts)) and the `Set-Cookie` the proxy re-issues ([`session-cookies.ts`](apps/web/src/shared/api/session-cookies.ts)). Both are security decisions that a diff does not show, and neither is a component: a component that would break is one `check-types` and Steiger already refuse.

All of them run through turbo, which builds `@repo/contracts` first — the specs import its schemas as values, and unlike `lint` and `check-types` they need the compiled `dist/`, not the sources.

The e2e tests wipe the tables before every test — do not run them against a database whose data you care about.

`pnpm test:browser` is the browser suite of [`apps/web/e2e`](apps/web/e2e): Playwright, Chromium, the scenarios of [`docs/e2e-scenarios.md`](docs/e2e-scenarios.md). It needs no running stack and touches none — it builds both applications and starts a hermetic stack of its own ([`apps/web/e2e/stack.ts`](apps/web/e2e/stack.ts)): a Postgres and a Redis in the Docker Compose project `booking-e2e` on ports 5433 and 6380, recreated empty on every run and seeded with the demo data, a stand-in for Stripe on 3202 ([`apps/web/e2e/stripe`](apps/web/e2e/stripe)), the API's production build on 3201 sending its Stripe calls there (`STRIPE_STAND_IN_URL`), and `next start` on 3200 with its Data Cache in memory (`DATA_CACHE_IN_MEMORY`). So it runs beside `pnpm dev` and never reaches the development database. The first run needs the browser: `pnpm --filter @repo/web exec playwright install chromium`. The report lands in `apps/web/playwright-report` (`pnpm --filter @repo/web exec playwright show-report`), and a failure leaves its trace, screenshot and video in `apps/web/test-results`, beside the output of the three servers (`test-results/servers/api.log`, `web.log`, `stripe.log`), which goes there rather than into the reporter's. The containers stay up after a run; `docker compose -p booking-e2e down` stops them.

`pnpm test:browser:stripe` runs the same suite against the same stack with Stripe's side real (`E2E_TARGET=stripe`, [`apps/web/e2e/target.ts`](apps/web/e2e/target.ts)): the scenarios marked for every target and for real Stripe only in [`docs/e2e-scenarios.md`](docs/e2e-scenarios.md) — tagged `@every-target` and `@real-stripe-only` in the specs — on the desktop alone. It is how the payment and payout paths are checked against Stripe before anything else is trusted with them. The two Stripe keys are the one thing it takes from the root `.env`, and only test keys are accepted; the API runs in production mode, as deployed — so the sandbox has to be a platform account in the snapshot's country (`PAYOUT_PLATFORM_COUNTRY`, Poland today), or the API refuses to start and the reason is in `test-results/servers/api.log` — under a `STRIPE_SITE` new on every run, so a developer's own stack and its `stripe listen` hear the run's events and leave them alone, and the other way round. Stripe's events reach the run's API through two `stripe listen` processes the suite starts and stops itself — the Stripe CLI of `@repo/web`'s dev dependencies, run on the host because the API listens on 127.0.0.1 — signed with the secret the CLI keeps for the key; their output goes to `test-results/servers/stripe-payments.log` and `stripe-payouts.log`. A stay is paid with the test card in Stripe's own form. It writes to the sandbox — payments, refunds and, through the payouts scenario, a connected account per run that the application has no way to close — so it is run on purpose, never in CI and never retried: a failure on Stripe's side is what it exists to show.

`pnpm test:browser:live` runs the scenarios marked for every target against the live demo (`E2E_TARGET=live`, [`apps/web/e2e/live.ts`](apps/web/e2e/live.ts)), on the desktop, starting nothing and building only the contract. It signs in as two accounts of the suite's own there, a guest and a host, whose password is `E2E_LIVE_PASSWORD` — in the root `.env` locally, a repository secret for [`.github/workflows/live.yml`](.github/workflows/live.yml), which runs it every morning and on demand, apart from the pull request checks. The demo's seed writes both accounts, so the API's service on Railway has the same `E2E_LIVE_PASSWORD` ([Seeding the deployed database](#seeding-the-deployed-database)). To replace either account, verify a real mailbox through sign-up and configure its address through `E2E_LIVE_GUEST_EMAIL` or `E2E_LIVE_HOST_EMAIL`. A missing or blocked account fails the run. The demo's own accounts are never used, so a visitor's lists stay theirs. A scenario creates its listing as the suite's host and pays with the test card in Stripe's own form, through the demo's Stripe sandbox; before the scenarios and after them the suite cancels every stay of its guest that can still be cancelled and retires every listing of its host, so the demo is left as the run found it — a stay that has begun, ended early or been reviewed cannot be taken back and stays, on a retired listing. A stopped demo (Railway's edge answering for the API, `x-railway-fallback`) skips every scenario with a notice; a demo that is up and answers badly fails the run. The whole run is one visitor to the rate limiter — Vercel writes the address itself — so it keeps a pace ([`apps/web/e2e/pace.ts`](apps/web/e2e/pace.ts)): eight sign-ins a minute of the API's ten, and a pause before a test whenever a route's budget the answers report runs low, kept in one file for the machine across runs, since the limiter remembers the address rather than the run. The password stays out of everything a run keeps: there is no trace and no HTML report on this target — a failure is read from the log and its screenshot and video in `apps/web/test-results`, which the workflow uploads without the error context, whose page snapshot reads every field. It writes to the live demo, so locally it is run on purpose.

Linting is strict: `--max-warnings 0` combined with `eslint-plugin-only-warn` means any remark fails the check. Formatting falls under the same umbrella through `eslint-plugin-prettier` — a file that drifted from `.prettierrc` fails `pnpm lint`. One command fixes it: `pnpm lint:fix`. Both `pnpm lint` and `pnpm check-types` must pass before a push.

The shared presets also lint Tailwind class lists with [`eslint-plugin-better-tailwindcss`](https://github.com/schoero/eslint-plugin-better-tailwindcss) (`packages/eslint-config/tailwind.js`, in `apps/web` and `packages/ui`): class order, duplicate or conflicting classes, unknown classes and deprecated or non-canonical spellings (`break-words` → `wrap-break-word`) are remarks, and `pnpm lint:fix` repairs all but the unknown and conflicting ones. The plugin reads the design tokens and `@source` directives from `packages/ui/src/styles/globals.css`, so a class from a custom `@theme` token is known to it. Line wrapping of class lists is off: Prettier does not wrap strings, and re-wrapping would rewrite every shadcn primitive on each `shadcn add`.

In `apps/web` the same script runs [Steiger](https://github.com/feature-sliced/steiger) after ESLint: the frontend is organized by Feature-Sliced Design, and Steiger owns that half of the checks entirely — layer boundaries, cross-imports between slices, sidesteps of a public API and the shape of the tree. ESLint keeps only the ordinary rules; it resolves nothing, and duplicating architecture rules there would just give them a second place to drift. The layout is described in [apps/web/README.md](apps/web/README.md).

## Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every pull request and on every push to `main`, as three jobs:

- **checks** — `pnpm lint`, `pnpm check-types`, `pnpm test`, `pnpm build`, the same commands as locally, over a root `.env` copied from `.env.example`. The build needs no running API: every page of `apps/web` that reads it is dynamic. A second web build uses a loopback Sentry DSN with source map upload disabled and checks that the client bundles include the DSN without `BrowserTracing`.
- **e2e** — Postgres 17 and Redis 7 as service containers with the credentials `docker-compose.yml` uses, the committed migrations applied by `db:deploy`, then `pnpm test:e2e`. `STRIPE_SECRET_KEY` and `STRIPE_PAYMENT_WEBHOOK_SECRET` are placeholders set on the job: every spec that boots the whole application needs them to start, and no spec depends on Stripe accepting them — the payment spec swaps the gateways for offline ones. A background job may still reach Stripe (the payout sweep finds the payable stay `payout.repository.e2e-spec.ts` writes); Stripe refuses the placeholder key, and the job only logs it.
- **browser** — `pnpm test:browser` in two shards (`--shard`), each a job on a runner of its own that builds both applications and starts its hermetic stack in Docker there, as it does locally; a `browser` job that passes only when both did keeps the required check's name. Chromium comes from a cache keyed by the Playwright version, and the builds replay from the **checks** job's Turbo cache, read and never written back — an earlier run's, since the jobs run side by side, so a package this change touched is built here; the suite's own files are not inputs of the frontend's build, so a change to a test alone replays it. One retry, and a test that passed only on it is reported as flaky; one worker per shard. Each shard's HTML report, which holds a failure's traces, screenshots and videos, is kept on every run, and the servers' output beside it when the shard fails, as artifacts; a shard stops itself after eight minutes, so a hang still leaves both rather than a cancelled job. It has no path filter, since a change to `@repo/contracts` or `@repo/ui` reaches a screen without touching `apps/web`, and a shard's budget is ten minutes — one that nears it is the signal to add another.

The **checks** job carries Turbo's local cache (`.turbo/cache`) between runs with `actions/cache`, so a package whose inputs did not change replays its result instead of running again. `TURBO_CACHE_MAX_AGE` and `TURBO_CACHE_MAX_SIZE` on the job keep it from growing with every run: Turbo evicts entries older than a week, then the oldest ones until the cache fits in 1 GB. The e2e job has no cache to carry, since `test:e2e` is never cached. A newer push to a pull request cancels its run in progress — on `main` every commit's run finishes, so each merge keeps a status of its own — and a job that runs past 20 minutes is stopped (a shard of the browser suite past ten).

What ships afterwards is in [Deployment](#deployment): the frontend to Vercel, the API to Railway from `.railway/railway.ts`, with the committed migrations applied before the new instance starts.

[`.github/workflows/payout-countries.yml`](.github/workflows/payout-countries.yml) runs every Monday at 06:00 UTC and on demand: it runs `stripe:sync-countries` and, when the payout countries snapshot changed, pushes it to the `payout-countries-sync` branch and opens a pull request into `main` — merging it is the decision to offer the countries it adds. It needs two repository secrets: `STRIPE_COUNTRIES_KEY`, a key of the platform's Stripe account (a restricted one allowed to read the account and the country specs is enough), and optionally `PAYOUT_COUNTRIES_PR_TOKEN`, a token with read and write access to contents and pull requests — a pull request the workflow's own token opens starts no workflow, so without it CI runs on the proposal only once its branch is pushed to by hand. "Allow GitHub Actions to create and approve pull requests" has to be on in the repository's Actions settings.

## Installing dependencies

Through pnpm only — `npm install` and `yarn` break `pnpm-lock.yaml`.

```sh
pnpm add <pkg> --filter @repo/web     # into a specific workspace
pnpm add -D <pkg> --filter @repo/api
pnpm add -w <pkg>                     # repository-wide tooling
```

Internal packages are wired in as `"@repo/ui": "workspace:*"`.

## Transactional email

Open Mailpit at `http://localhost:8025` after starting Compose. Sign-up emails carry a 24-hour link. Opening it lets the mailbox owner choose their name and password and create the verified account. Sign-up and password reset requests answer the same way for existing and unknown eligible addresses. Reset links last 30 minutes and require a verified mailbox. The reset page checks the link before showing the form. A successful reset ends existing sessions and asks the member to sign in again.

To change a known password, enter the current password and choose a new one in the profile. The caller receives a fresh session, every other session ends, and a notice goes to the verified address. Changing email requires the current password and confirmation at the new address, sends a notice to the previous mailbox, and ends existing sessions. All three credential changes revoke outstanding account links, reply tokens and push subscriptions.

The seed marks demo accounts so visitors cannot change their passwords or email addresses or delete them. No mail is sent to addresses on the reserved example domains. The forgot-password form refuses these addresses with `400` `EMAIL_RECEIVES_NO_MAIL` based on the domain alone.

Mail preserves the local part as typed, normalizes the domain using IDNA, and uses case-insensitive account lookup and uniqueness. New addresses use an ASCII dot-atom local part of at most 64 octets and a DNS address of at most 254 octets after normalization. Existing accounts keep their stored address and sign-in access. The profile can still verify legacy addresses. Demo addresses at example.com stay unconfirmed. Booking, payment, waitlist and unread conversation emails are off by default. Each group can be enabled in the profile. The same news reaches a browser as Web Push through an outbox of its own — see [Push notifications and the installed app](#push-notifications-and-the-installed-app).

The production sending and receiving domain is `mail.staydesk.dev`, verified in Resend (Ireland). To recreate its setup, copy the region-specific SPF, DKIM, return-path MX and receiving MX records shown by Resend into the Vercel DNS zone. Publish `v=DMARC1; p=quarantine; rua=mailto:support@staydesk.dev` at `_dmarc.mail.staydesk.dev` and check domain verification in Resend. Register the API's `/webhooks/mail` for `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.failed`, `email.bounced`, `email.complained`, `email.suppressed` and `email.received`. Set the mail variables above on the API and use the public site as its `WEB_ORIGIN`. Email links use `SITE_ORIGIN` when valid, then the first valid `WEB_ORIGIN`. The Resend adapter requires one of these origins at startup.

When delivery is paused, support checks the reason in Resend. Once the underlying issue is resolved and the mailbox owner requests delivery again, support removes the address from Resend's suppression list. A password reset for a previously verified address rechecks suppression in the background, so the user can recover access while signed out. The user can request a new confirmation from their profile to resume transactional copies.

Pending email requests are encrypted in Postgres. A retry after an uncertain provider response uses the original payload and idempotency key for up to 24 hours from the first recorded send attempt. Set a dedicated `MAIL_SNAPSHOT_SECRET` before enabling mail to keep pending requests readable across JWT secret rotations. The worker sets aside unreadable payloads, expired retry windows and deliveries that exhaust their send attempts, retaining the stored request and failure reason in Postgres. A Resend quota refusal holds the task until the daily or monthly UTC reset. A request rate refusal uses Resend's retry delay. Ready confirmations take priority over notification copies and digests. A digest whose previous sends were all refused is rebuilt after the reset, with a fresh reply address if the conversation is still unread.

Account links start their lifetime when the worker tries to send them. A quota or rate refusal resets that lifetime if every attempt was explicitly refused. When an earlier attempt may have reached the recipient, the original lifetime stays in effect. The worker records a failure if that link expires before it can retry. Repeat requests share the same queued link, including during a quota pause. A new email-change request revokes confirmation links for previous addresses.

The outbox keeps the encrypted request for up to seven days while waiting for the provider's delivery outcome. If Resend reports a quota-related `email.failed` after accepting the request, the worker can send it again in the next quota window with a new idempotency key. The failure reason is recorded in `mail_events.provider_failure_reason`. Other delivery failures are recorded for investigation.

The mail worker sets aside permanent provider failures such as a rejected API key. Other processing failures have a budget of 24 across queue jobs, with at most six send attempts. The webhook inbox also sets aside permanent provider failures and stops after 24 processing attempts. Inspect `failed_at` and `last_error` in `mail_outbox` or `mail_events` when the logs report a set-aside ID. For a send attempt, find `email.accepted` in `mail_events` by `outbox_id`, then read the signed provider events with the same `email_id` ordered by `created_at`. A delivery event confirms that the recipient's mail server accepted the message. The inbox keeps processed events for 90 days and removes expired account links. Emails about stuck payouts and refunds link to the admin dashboard for diagnostic details.

Conversation digests accept email replies for seven days. Blocking an account, pausing its email delivery or reconfirming its address revokes existing reply addresses. Automatic responses are ignored.

[ImprovMX Free](https://improvmx.com/pricing/) forwards `support@staydesk.dev` to the owner's mailbox. The Vercel DNS zone publishes `mx1.improvmx.com` (priority 10) and `mx2.improvmx.com` (priority 20) at the apex, with SPF `v=spf1 include:spf.improvmx.com ~all`. Manage the destination and check delivery logs in ImprovMX.

## Deployment

`apps/web` on Vercel, `apps/api` on Railway. The two are different sites however the domains are arranged, and a preview deployment on a throwaway `*.vercel.app` hostname is a different site again — which is why the browser never talks to the API directly. It calls `/api/...` on the frontend, `apps/web/app/api/[...path]/route.ts` forwards the request, and the session it holds is a first-party cookie of whatever hostname it happens to be visiting.

That removes three deployment problems rather than one. There is no `SameSite=None` for Safari's tracking prevention to drop. There is no CORS to keep in step with a list of origins. And a preview deployment can be pointed at any API and still log in, instead of needing a staging backend of its own.

`.railway/railway.ts` describes the API service as [Railway Infrastructure as Code](https://docs.railway.com/infrastructure-as-code); the `railway` devDependency is the SDK it imports. Railway's Root Directory stays the repository root — pnpm workspaces do not build from a subdirectory — so the service is narrowed by its commands instead:

- `buildCommand` filters turbo down to `@repo/api`, which builds `@repo/contracts` on the way;
- `watchPatterns` keeps a frontend-only push from redeploying the backend;
- `preDeploy` runs `db:deploy` before the new instance starts — committed migrations only, never `migrate dev`;
- the Node major is pinned by `devEngines.runtime` (`26`, the one CI runs) and `engines.node` (`26.x`) in the root `package.json`. Railpack reads `devEngines.runtime` first; pnpm leaves both alone, since neither sets `onFail` or `engineStrict`, so a local Node 24 installs with a warning at most;
- `healthcheck` is `/health`, which answers `200` only once the new instance reaches Postgres and Redis, so Railway keeps the old one serving until it does;
- the API writes its logs to stdout as JSON lines (pino):
  - only because `NODE_ENV` is `production` — anything else pretty-prints them through `pino-pretty`, a dev dependency, and fails at boot where dev dependencies were not installed;
  - every line names its level (`"level":"error"`, which Railway colours and `@level:error` finds) and states its time in ISO 8601, a boot that fails included; the route-by-route listing Nest prints at every boot is left out;
  - one line per request with its id, method, path, status and time. `userId` and `responseTime` are top-level fields Railway's log view filters by (`@userId:…`); the request's own sit nested under `req` and `res`, which Railway does not document filtering into;
  - an `X-Request-Id` the caller sends is kept and every answer names its own, so a failed request can be found by the id in its headers. The frontend's BFF names every browser request with an id of its own before forwarding it — one a browser sent is dropped — and logs it with a line of its own on Vercel, beside Vercel's `x-vercel-id`, so the id a user quotes from an answer finds both halves;
  - a Redis that cannot be reached is two lines per client — a warning when the queue, worker or event connection loses it and a line when it has it back — rather than a stack per reconnect attempt on stderr;
- `start` is a plain `node` on `apps/api/dist/main`: the port comes from Railway's `PORT` and the host from `API_HOST`, both of which `src/main.ts` already reads. Not `pnpm start` — that keeps pnpm and the Nest CLI resident beside the API, about 180 MB of memory doing nothing. `--max-semi-space-size=2` caps V8's young generation at 2 MB: since Node 24 it is sized from the memory the container can see and is not given back after a burst, which held the API about 80 MB above its working set; measured on Node 26 the cap brings it from ~270 MB to ~190 MB with no change in request throughput.

The file exports the partial `api`, so it owns only the resources it declares: Postgres and Redis live in the same project but stay managed in the dashboard, and an apply never deletes them. A change to the file reaches Railway through the CLI rather than a push — `railway config plan`, then `railway config apply` once the plan shows only the intended changes.

The API replica runs in `us-east4-eqdc4a` (Virginia), next to Vercel's default function region `iad1` (Washington, D.C.): the frontend proxies every browser call to the API, so the two are kept in neighbouring data centres. Postgres and Redis are not part of the file and have to be moved to the same Railway region in the dashboard, otherwise the API crosses an ocean on every query. The Vercel Node major is pinned by `engines.node` (`26.x`) in `apps/web/package.json` — Vercel reads it from the project's Root Directory, not from the repository root — and overrides the Node.js Version setting of the dashboard. The Vercel region is pinned in `apps/web/vercel.json` (`regions`), which Vercel reads only when the project's Root Directory is `apps/web`; the same setting lives in the dashboard under Settings → Functions → Function Region, and the file wins over it.

Postgres is a service in the same Railway project, and `DATABASE_URL` is set as a reference to it (`${{Postgres.DATABASE_URL}}`) rather than copied — the credentials then survive a rotation. The rest of the variables from the table above are set by hand; the JWT secrets are generated (`openssl rand -hex 32`), not taken from `.env.example`.

Stripe needs one more step on each side. The webhook endpoint is registered in the Dashboard at `https://<api>/payments/webhook` for `payment_intent.amount_capturable_updated`, `payment_intent.succeeded`, `charge.refunded`, `refund.failed`, `charge.dispute.created` and `charge.dispute.closed`, and its signing secret becomes `STRIPE_PAYMENT_WEBHOOK_SECRET` on Railway beside `STRIPE_SECRET_KEY` and a `STRIPE_SITE` of the deployment's own (`production`); a second destination, "Your account" with the thin events `v2.core.account[configuration.recipient].capability_status_updated` and `v2.core.account[requirements].updated`, goes to `https://<api>/payouts/webhook` and its secret to `STRIPE_PAYOUT_WEBHOOK_SECRET`; `STRIPE_PUBLISHABLE_KEY` goes to Vercel, as a runtime variable like `API_ORIGIN`. Both destinations deliver in the API version the API pins (`STRIPE_API_VERSION` in `apps/api/src/payment/infrastructure/stripe.ts`); the API logs a warning when an event arrives in another.

The site lives at `staydesk.dev`, a domain of the Vercel project with `www.staydesk.dev` redirecting to it. `.dev` is on the browsers' HSTS preload list as a whole, so the domain answers over HTTPS only, from the first visit; Vercel issues the certificate. Nothing in the code names the domain: `SITE_ORIGIN` is set to `https://staydesk.dev` on Vercel — the canonical links, the shared links and the JSON-LD are built on it — and `WEB_ORIGIN` on Railway, for `/docs`. The session cookie, the BFF and Stripe's `return_url` all follow the host the page is open on, so a preview on `*.vercel.app` keeps working beside it.

On the Vercel side `API_ORIGIN` is a runtime variable of the frontend — it is read on the server, never inlined into the bundle, so a changed API address is a redeploy without a rebuild. `TRUST_PROXY` on the Railway side has to account for the extra `X-Forwarded-For` entry the frontend server's own request produces, or the rate limiter buckets every visitor together.

While nobody uses the deployment, its Railway services can be stopped so they bill no compute, and started again later; volumes keep the data in between. `scripts/railway-power.sh` does it for the project the Railway CLI is linked to (`railway login`, `railway link`): with no arguments it asks what to do, otherwise it takes `stop`, `start` or `status` and optionally the service names (by default `Postgres Redis @repo/api`, started in that order and stopped in reverse). Stopping removes each service's latest deployment, so starting deploys it again from its source — the image for Postgres and Redis, the latest commit of the tracked branch for the API.

It needs the Railway CLI, installed once with `npm i -g @railway/cli`. The root scripts wrap it.

Interactive menu — stop, start or status:

```sh
pnpm railway
```

Status of the linked project:

```sh
pnpm railway:status
```

Stop every service (`railway down`, after a confirmation):

```sh
pnpm railway:stop
```

Start every service again (`railway redeploy`):

```sh
pnpm railway:start
```

Service names narrow any of the three to those services:

```sh
pnpm railway:start api
```

### Sentry

Set `NEXT_PUBLIC_SENTRY_DSN` for `booking-web` on Vercel. Set `NEXT_PUBLIC_SENTRY_ENVIRONMENT` to `production` for Production and `preview` for Preview if monitoring is enabled there. Next.js uses `/api/monitoring` to forward browser events to the configured project under the site's CSP. The SDK uploads Next.js source maps during the Vercel build when `SENTRY_AUTH_TOKEN` is available.

Set `SENTRY_DSN` for `booking-api` and `SENTRY_ENVIRONMENT=production` on Railway. The Railway build runs `pnpm --filter @repo/api sentry:sourcemaps` after Turbo so Debug IDs are injected into the deployed JavaScript. Set `SENTRY_AUTH_TOKEN` on both build platforms through their secret settings. The upload step uses the matching project on each platform.

With a DSN set, the Next.js server samples all traces when its Sentry environment is `development` and 10% otherwise. The API samples 10% in `NODE_ENV=production` and all traces otherwise. The browser SDK reports errors through `/api/monitoring`. Browser tracing is disabled. Use the `correlation.request_id` field on a captured HTTP error to find its Vercel or Railway log. Keep real DSNs empty in regular local runs and CI.

### Seeding the deployed database

The deployment is a portfolio demo, so its database can be reset to the demo data. Migrations are applied by the API's `preDeploy` step; the seed is not, and runs inside the API's container, where the private `DATABASE_URL` works and the database needs no public address:

```sh
pnpm db:seed:railway
```

The script is `railway ssh --service @repo/api -- pnpm --filter @repo/api db:seed`, so it needs the Railway CLI logged in and linked (see above), a running deployment of the API, and an SSH key registered with Railway (`railway ssh keys`). It asks for no confirmation. The seed runs from the dev dependencies (`prisma`, `ts-node`) that the image keeps unless `RAILPACK_PRUNE_DEPS` is turned on for the service.

The seed deletes every review, booking, conversation, listing and user before writing, so anything visitors created goes too, and restores the demo logins with `DEMO_PASSWORD`. Set the same value on the Railway API service and on Vercel to enable prefilled sign-in. It writes the live browser suite's two accounts too when `E2E_LIVE_PASSWORD` is set on the Railway API service, with the value of the repository secret; without it a reseed leaves that suite nobody to sign in as, and its next run fails. Payment events and refund failures are not touched — they carry no foreign key that would stop the delete, so a reseed neither fails on them nor clears them. The stays are dated from the day the seed runs — run it again when the demo bookings have aged into the past.

### Resetting the deployed database before a release

Since the deployment holds demo data only, a migration may add a required column with no default and no backfill. It then runs only over an empty table, and `preDeploy` fails while the demo rows are there. `20261130120000_add_listing_address` is the first one of that kind: `listings.address` is `NOT NULL`, and the demo listings have none. `20261202193515_add_listing_map_point` is the second: `map_latitude` and `map_longitude` are drawn from the exact coordinates of the address, which older addresses may lack. Releasing a migration like that takes three steps, in this order:

1. Before the release reaches Railway, empty the database from the deployment still running. Every table is dropped and the migrations that deployment knows are applied again:

   ```sh
   railway ssh --service @repo/api -- pnpm --filter @repo/api exec prisma migrate reset --force
   ```

2. Deploy the release. `preDeploy` applies the new migration to the empty tables.
3. Write the demo data back with `pnpm db:seed:railway` (above).

Between steps 1 and 3 the demo has no accounts and no listings. Like the seed, the reset wipes everything visitors created, so it is run only on purpose.

### Setting up the maps key

The maps are optional: with `GOOGLE_MAPS_API_KEY` empty no Google script is loaded and every page falls back to text. A listing's exact point lives inside its private address; public reads carry `location`, a point the API draws at random within 400 m of it (`APPROXIMATE_LOCATION_RADIUS_M`) when the listing is created, and again only when the exact point moves out of that circle. The listing page draws that circle, and the stay page draws the exact point through the Maps Embed API wherever the address itself is shown. In the listing form the address is looked up with Places Autocomplete and its point set with a draggable pin; without a key the host types the coordinates. The catalogue stands beside a map of the page's listings, each a marker with its nightly price at its public point; on a desktop with `GOOGLE_MAPS_SIGNING_SECRET` set, up to a window of about 2245 × 1337 CSS pixels (a larger one would show the picture with grey bands around it, so it loads the live map at once), the map first stands as a signed Maps Static API picture at the camera the server works out, with the prices as the page's own buttons over it, and the live map replaces it when the pointer or the focus enters the map or a price is pressed, starting at the same camera — a visitor who only reads the list costs one static map load — four on a retina screen, which asks for the picture as tiles at its own density — and no dynamic one; one who reaches for the map costs both. Moving the map writes the area in view into the address as `bounds` (`south,west,north,east`), widened to a grid of 64 px at its zoom so a small pan asks the API nothing new, and the list follows it — without a key the parameter still filters, so a link carrying one answers the same.

Done once in Google Cloud by the owner of the deployment:

1. A billing account with a card — the key does not work without one. The demo stays inside the free monthly caps of each SKU (10,000 calls for Dynamic Maps, Static Maps and Places Autocomplete; the Maps Embed API is free without a cap).
2. Enable the Maps JavaScript API, Places API (New), Maps Embed API and Maps Static API.
3. Create a key restricted to those four APIs and to the HTTP referrers `https://staydesk.dev/*`, `http://localhost:3000/*` and the Vercel preview hostnames. Use the actual `WEB_PORT` in the localhost referrer if it differs from `3000`.
4. Set daily quotas well under the free caps (for instance 300 map loads, 300 static maps and 300 autocomplete sessions a day) and a budget alert at $1. In the Maps Static API's quotas, set "Unsigned requests" to 0, so a static map asked for without the signature is refused.
5. Copy the URL signing secret from the Maps Static API's credentials page ("URL signing secret") into `GOOGLE_MAPS_SIGNING_SECRET`. It stays on the server: the frontend signs each static map's address (`static-map-url.ts`) and hands the browser the signed address only. A signature never expires and the catalogue is public, so anyone can collect signed addresses — for any area, since the camera follows `bounds` — and ask for them again; it pins what a picture is (its size, scale, format, no markers), not how often it is drawn, and the daily quota of step 4 is what caps that. Without it the catalogue loads the live map at once, as it would without a static map at all.
6. Create a Map ID (JavaScript, vector) for `GOOGLE_MAPS_MAP_ID`. Without one the catalogue uses price buttons in map overlays, and the form uses the classic `google.maps.Marker`. Google has deprecated that pin and logs a warning where it is drawn. Every map is drawn raster whatever the Map ID says (`renderingType`), the kind the CSP was checked against.
7. Put the three variables on Vercel as runtime variables, like `STRIPE_PUBLISHABLE_KEY`, the signing secret as a sensitive one; the API needs none of them.

## Build cache

Turborepo caches task results locally in `.turbo`. Cacheable tasks are described in `turbo.json`; `dev` is not cached (`cache: false`, `persistent: true`) but depends on `^build` — otherwise the apps would start before `@repo/contracts` is built.

[Remote Caching](https://turborepo.dev/docs/core-concepts/remote-caching) through Vercel is optional: `pnpm turbo login`, then `pnpm turbo link`.

## Useful links

- [Glossary](docs/glossary.md) — the domain, the money flows and the architecture in plain words, from "hold" and "payout reservation" to "set aside" and "BFF"
- [Turborepo: tasks](https://turborepo.dev/docs/crafting-your-repository/running-tasks) and [filters](https://turborepo.dev/docs/crafting-your-repository/running-tasks#using-filters)
- [Next.js App Router](https://nextjs.org/docs/app)
- [NestJS](https://docs.nestjs.com)

## License

[MIT](LICENSE)
