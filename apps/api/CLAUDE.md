# apps/api — NestJS

## Stack

NestJS 11 on Express, TypeScript, Jest + Supertest. CommonJS (unlike `apps/web`) — built by `nest build` into `dist/`. Storage is PostgreSQL (docker-compose in the root) through Prisma 7. Redis (also in docker-compose) backs five BullMQ queues — `booking-expiry` (the delayed job that releases an unpaid hold, the repeatable sweep behind it, the withdrawal of a released hold's PaymentIntent, the refund a cancellation or an early end owes and a sweep of its own for the refunds still owed), `host-payout` (see "Host payouts") and `payment-event` (the webhook inbox's worker, its sweep and a daily prune, see "Payments"); the fourth, `mail`, delivers confirmations, notification copies and unread conversation digests through `MailGateway`; the fifth, `push`, carries the ids of due push tasks and deliveries from Postgres to the worker that sends them through `PushGateway` (see "Push" below). Resend sends over HTTPS in production, Mailpit captures local SMTP, and API e2e tests use an in-memory gateway. The signed Resend webhook records delivery events and places replies through ConversationService. The other services schedule through ports (`BookingJobs`, `PaymentEventJobs`, `PayoutJobs`, `PushJobs`) and never name a queue, and every processor logs its failed jobs (`logJobFailure` in `src/common/job-failure.ts`), which BullMQ otherwise keeps to itself — a run that only found a lease taken (`RetryLaterError`: `PaymentEventBusyError`, `CancellationInProgressError`, `SettlementInProgressError`) as a warning without a stack, everything else as an error; and every queue adapter and processor listens for its client's `error` events and reports them through `RedisOutage` (`src/common/redis-outage.ts`) — a warning when it loses Redis, a line when it is back, nothing per retry — because BullMQ writes an `error` nobody listens for straight to stderr with its stack, outside the structured log; a new queue adapter or processor has to listen the same way; `@nestjs/bullmq` is pinned to `11.x` because `12` is ESM-only and `nest build` / Jest here are CommonJS, `@nestjs/terminus` is pinned to `11.x` for the same reason, and `web-push` to `3.x` (`4` is ESM-only, with no types of its own; `@types/web-push` follows the `3.x` line); and `ioredis` is a direct dependency because `bullmq` 6 no longer bundles it. The same Redis carries the pub/sub behind the event stream (`RealtimeService`, two connections of its own, whose errors go through `RedisOutage` too). Payments go through Stripe (`stripe`, the Node SDK), behind the `PaymentGateway` port of the payment module — see "Payments" below.

The configuration is shared with the rest of the repository: `tsconfig.json` extends `@repo/typescript-config/nest.json`, `eslint.config.mjs` extends `@repo/eslint-config/nest-js`. Declared locally are only `outDir`, `rootDir` and `types` — TypeScript 6 infers neither of the last two: without `"types": ["node", "jest"]` the Jest globals are gone, and `tsconfig.build.json` narrows `rootDir` to `./src` (so `dist/main.js`, not `dist/src/main.js`) and pins `tsBuildInfoFile` inside `dist`, since one derived from that `rootDir` would land outside it, survive `deleteOutDir` and make the next `nest build` emit nothing. The stock Nest CLI settings (`noImplicitAny: false`, a disabled `no-explicit-any`, its own `.prettierrc`) were removed deliberately — do not bring them back when updating Nest or generating new files.

## Layout

Nest's modular organization: every domain area gets its own folder with `*.module.ts`, `*.controller.ts`, `*.service.ts`, and `dto/` and `entities/` when needed. The tree itself is not copied here — `ls`/`find` over `apps/api/src` is always current. Never edit `src/generated/prisma`: it is the generated client, gitignored.

`mail` uses the same internal layers as the payment modules. `domain/` holds recipient and
notification rules. `application/` owns delivery, confirmation and inbox processing, and
defines `MailGateway` under `ports/`. `infrastructure/` implements the port and holds the
Prisma repositories, Resend webhook parser and outbox relay. `presentation/` holds HTTP
controllers and DTOs. Registration, notifications and messages write their outgoing
mail tasks in the same Postgres transaction. Postgres keeps those tasks through delivery,
and the relay restores unfinished BullMQ jobs after Redis loses them. The worker encrypts
and saves the provider payload before sending so retries use the same request. Postgres
keeps the delivery and processing failure counts across queue jobs. A Resend quota refusal
defers the task until the next UTC quota window. The incoming inbox has its own Postgres sweep
and stores the hash of a reply address for routing. Delivery events resolve recipients to
account IDs before persistence. A reply's receipt time determines whether the token was within
its validity window. Both sweeps skip rows with `failed_at` set.

`push` is laid out the same way: `domain/push-policy.ts` holds the groups, the quiet hours,
the hourly limit, the lifetime and the retry schedule as pure functions; `application/`
the routes' service, the worker's `PushDispatcher` and the two ports; `infrastructure/` the
Web Push adapter, the repositories, the queue, the worker and the outbox relay.

## Prisma

- Prisma 7 does not read `.env` on its own — `prisma.config.ts` loads the root `.env` through `process.loadEnvFile`; run the CLI only through the `db:*` scripts of `apps/api` (`pnpm --filter @repo/api db:migrate` and so on).
- The client is generated into `src/generated/prisma` (`prisma generate`, which also runs in `postinstall`); the directory is gitignored and in the ESLint ignores. The generator sets `importFileExtension = ""` — otherwise ts-node does not resolve the `.js` imports in the seed.
- Database access goes through `PrismaService` only (injected; `PrismaModule` is imported by the feature module). Do not create `new PrismaClient` inside services.
- **Every entity gets a repository.** The queries never sit in a service: they move one step further out, into a `*.repository.ts` next to it — `user/`, `auth/`, `listing/` and `booking/` all have one, and a new domain area comes with one in the same change. The repository owns the query, the transaction and the mapping of rows onto the contract types, and it translates driver-specific failures (a `P2002` becomes `EmailAlreadyRegisteredError`) so that no Prisma symbol reaches the service. Four helpers in `src/prisma/prisma.errors.ts` are what it translates through: `isPrismaError(error, code)` narrows the error, `violatedConstraint(error, leaf)` reads which constraint gave way, and `isExclusionViolation(error)` recognises the `EXCLUDE` constraint of phase 4. The second exists because Prisma 7 talks to Postgres through a driver adapter, which leaves `meta.target` and `meta.field_name` unset and reports what it knows under one nested path instead — that path is written down once there, and a repository only describes the leaf it expects (`{ fields }` for a unique conflict, `{ index }` for a foreign key). The third reads the same nested path for the raw SQLSTATE (`23P01`) rather than a Prisma code, which is generic for an exclusion violation and could move between versions. The fourth, `isCheckViolation(error, constraint)`, does the same for a `CHECK` (`23514`), and reads the constraint's name out of the message, since the adapter reports no constraint field for one. The service keeps the rules and the HTTP exceptions. The direction holds both ways: a type both layers need (`IssuedRefreshToken`) lives in `auth.types.ts`, so the repository never imports from a service. A repository is a plain `@Injectable()` class injected by its own type — not an interface behind a token: a second implementation of "Postgres" is never coming, and the seam that does need one is an external service (Stripe), not the database.
- The rule holds even where the module is plain CRUD, and `listing` is that case: the two files buy a service that can be unit-tested against a fake instead of a query builder, one place for `P2025` to become a `null` the service reads as a lost race, one place for the `deleted_at` of the soft delete below, and no second decision to take the day the module grows a rule. `booking` shows what that day looks like — it owns rules about who may read and cancel a row, and phase 4 added the locking transaction (`SELECT ... FOR UPDATE`, the lazy hold sweep, the `EXCLUDE` backstop) to the repository that was already there. What a repository does not get is an interface behind a token, see the line above: the split is between the rules and the queries, not between two implementations of Postgres.
- The check-in/check-out columns are `@db.Date`, while dates are exposed as `YYYY-MM-DD` strings (the mapper in `BookingService`); the contract did not change when the storage did.
- **Money is whole cents everywhere but the interface, and every name says so**: every price and amount column is an `integer` of cents named `*_cents` (`price_per_night_cents`, `amount_cents`), the contract's fields are `*Cents` (`pricePerNightCents`, `amountCents`, `priceCents`) and parse into the branded `Cents` of `packages/contracts/src/money.ts`, and Stripe counts in the same integers, so nothing between the database and the provider converts. An integer stores every price and every sum of nights exactly, which a float does not; the name is what stops a reader taking `12050` for twelve thousand. A booking stores its `currency` beside the amount (`bookings_currency_supported` holds it to `CURRENCY`), and the nights its amount adds up from in `booking_nights` with the discount its rate took off them in `discount_cents` (`amount_cents = Σ nights − discount_cents`, `bookings_discount_within_amount`) — written by the same insert from the same `quoteStay` of `@repo/contracts`, answered by `GET /bookings/:id` (`bookingDetailSchema`), empty for stays taken before `store_money_in_cents`. Rates are basis points (`PLATFORM_FEE_BPS`), never a float. Turning cents into the currency itself — a label, an input box — is `apps/web`'s job alone.
- **The ceiling on a price is written on both ends, and the two move together.** `MAX_PRICE` in the contract is what a request is refused against; `listings_price_within_contract` (a `CHECK`, raw SQL like the `EXCLUDE` constraint and the partial indexes) is the same number on the column. The number lives in the constraint rather than in the width of the type on purpose — moving it is a `CHECK` to rewrite instead of a table. The constraint is unreachable over HTTP — zod answers `400` first, which is why nothing translates SQLSTATE `23514` for it — and it exists for the writes that go around the API: the seed, a later migration, an import, `psql`. A price above the ceiling fails on the way out rather than on the way in, because the frontend parses every response against `listingSchema`, so one such row takes a whole catalogue page down with it. Raising the ceiling is one change in the contract plus a migration; `integer` holds about twenty times today's `MAX_PRICE` (99 999 999 cents, Stripe's ceiling for one charge, so a night at the ceiling can still be paid for) before the column has to change too.
- **A nightly price is a default plus exceptions.** `listings.price_per_night_cents` stays the default — the catalogue shows, filters and sorts by it alone — and two tables hold the exceptions: `listing_weekday_prices` (one row per listing and `Weekday`, an enum spelled in lower case so it is the contract's `weekdaySchema` as it is) and `listing_date_prices` (one row per listing and `@db.Date`). A night costs its date's price, else its weekday's, else the default — the order `listingPricingSchema` documents and `nightlyPrice` in `@repo/contracts` applies. The listing page quotes a stay by it, and so does the hold: `BookingRepository.create` reads the prices through `readPricedListing` (`src/listing/listing-pricing.ts`) under its `FOR UPDATE` lock and stores `quoteStay`'s nights, discount and total as the booking's `booking_nights`, `discount_cents` and `amount_cents` — the same function, never a restatement of the order. The non-refundable rate (`createBookingSchema.rate`) is a discount off the total, `listings.non_refundable_discount_bps` read under the same lock, and it freezes `NON_REFUNDABLE` as the stay's policy whatever the listing's own; a listing without the rate refuses it (`RateNotOfferedError`, `400`). A listing under the `NON_REFUNDABLE` policy offers no such rate — its standard one already refunds nothing: `createListingSchema` refuses a body naming both, and a `PATCH` naming one half that meets the other on the row is refused by `listings_rate_beside_refundable_policy` in the statement that writes it, which `ListingRepository.update` translates (`isCheckViolation` → `RateUnderNonRefundablePolicyError` → `400` in the contract's words, `RATE_UNDER_NON_REFUNDABLE_POLICY`) — the one `CHECK` reachable over HTTP, because no schema sees the row. `weekdays` is a strict object: an unknown key is a `400`, because a stripped one would be a `PATCH` that replaces the set with an empty one and answers `200`. Both tables cascade from the listing and carry the same price `CHECK` as the column (`*_price_within_contract`). They travel as `pricing` on `POST`/`PATCH /listings`, and a `PATCH` that carries it replaces the whole set: `ListingRepository.update` writes the listing row first in the same statement, which locks it, so two saves of one listing's prices queue instead of colliding on the key. The explicit `updatedAt` it adds to `data` whenever prices are present is what makes the row written at all — given nested writes alone, Prisma issues no `UPDATE` of the parent — and `e2e/specs/listing.e2e-spec.ts` races ten saves to hold it there. Only `GET /listings/:id` reads them back (`listingDetailSchema`), and only the dates from the earliest today of any zone on (`earliestToday`, UTC−12) — not UTC's today, because a listing west of Greenwich still sells tonight after midnight UTC (`isCheckInDayPast`) and its page has to quote that night at the price `create` charges; `createListingSchema` refuses a date price before the same bound, so a save, which replaces the dates whole, keeps that night's. Past rows are never swept, they drop out of the reads and out of the table at the next save.
- A booking references a listing with `onDelete: Restrict` and a guest with `onDelete: Cascade`, and a listing references its owner with `onDelete: Restrict` as well. The restrict is deliberate — a listing somebody has booked is not something the database will let go of, because that would take their stay down with it — and it has to hold one level up too: a cascade from `users` would have to delete listings that bookings restrict, so it would promise an account deletion the database refuses to perform. Removing an owner therefore lets go of the listings first, which is the delete order everywhere rows are wiped anyway: bookings, then listings, then users (`e2e/support/database.ts`, `prisma/seed.ts`). Nothing in the API deletes a user row: erasing an account (`DELETE /users/me`, "Deleting an account" below) scrubs the row and keeps it, so neither the cascade nor the restricts are ever reached outside the cleanups.
- **`DELETE /listings/:id` retires the listing, it does not remove the row** (`deleted_at`). The constraint above is why: a booking names where the stay was, so the row has to outlive the offer, and refusing the delete outright reached an owner as a `409` that anyone with one finished stay in their history could never get past. Retired means out of the catalogue, off its owner's dashboard, `404` on the way back, and closed to new bookings — the stays already taken against it keep their record.
- **`ListingRepository` owns what "still offered" means**, and that is what makes the soft delete affordable: the condition is written once as the exported `STILL_OFFERED`, every read of the class is narrowed by it unless it says otherwise, and a call site cannot forget a filter it has no way to spell. Three paths say otherwise, and only for an admin: `findEditable` with no owner (an admin's `GET /listings/:id/edit` reads a retired listing too, for its address), and `findById` and `update` with `includeRetired`, which `ListingService.update` sets only for an admin's address-only `PATCH`. An owner's reads and writes stay narrowed. Queries over `listings` outside the class state whether they narrow. `LookupRepository.findOwners` checks `deleted_at IS NULL` in its SQL scope. `ConversationRepository.start` does, by spreading `STILL_OFFERED`: a thread cannot begin about a retired listing. `BookingRepository.findByIdWithListingOwner` deliberately does not, because it resolves the listing of a stay whether or not it is retired and the stay is what the row was kept for; `LookupRepository.findListings` does not either, for the same reason — it offers the listings stays were taken against. Phase 4's `create` in `BookingRepository` reads `deleted_at` itself under the `FOR UPDATE` lock — the one place the check has to be atomic. A new query over that table has to answer the same question.
- **What every keyset page shares lives in `src/common/paging.ts`**, and the two that exist are what put it there: `Page<Row>` (`{ items, hasMore }` — the shape a repository answers with, `hasMore` rather than a count, which the service turns into `nextCursor`), the envelope a cursor is written in (`encodeParts`/`decodeParts` — the base64 spelling, the separator, the `sort` and the `id`), `readCursor`, the two refusals, and the `newest`/`oldest` pair every list offers (`CREATED_AT_ORDER`, `afterCreatedAt`). What stays with a resource is the half that knows the domain: which columns its orderings are made of and how each key is read back. **The first part of the envelope is the resource that issued the cursor** (`listings`, `bookings`), and it is not a formality — every list here spells a cursor the same way, so a `newest` one of the catalogue is a timestamp and a uuid exactly as a `newest` one of the stays is, and without the tag each would decode as a good place in the other. A third paged resource adds a tag and a key parse, and nothing else.
- **The catalogue is a keyset page, and the ordering, the cursor and the index are one decision.** `GET /listings` orders by the pair `ORDER_BY` in `listing.repository.ts` names, `catalogue-cursor.ts` encodes that pair into the opaque `nextCursor`, and a raw-SQL migration indexes exactly it, partial on `deleted_at IS NULL` — Prisma can spell neither the `WHERE` nor the sort direction, the same reason the `EXCLUDE` constraint is hand-written. Changing one of the three means changing all three. The comparison against the cursor is written out as a `where` rather than handed to Prisma's own `cursor` option, because that one resolves the row by id first and a listing retired between two pages would end the catalogue early; `limit + 1` rows are read so `nextCursor` can be issued without a second `count`. A cursor this API did not issue is a `400` — the value comes from a URL, so it is parsed as untrusted input, and a silent first page would answer a question nobody asked.
- **`GET /bookings` is a keyset page too, and the second one is what moved the shared half out.** The list has three scopes and one of them has no ceiling — an admin's is every stay on the site — so the read takes the same `cursor`/`limit` pair the catalogue does (`PAGING` in `packages/contracts/src/query.ts`, spread into both query schemas), issues the same opaque cursor (`booking-cursor.ts`, ordered by `created_at` or `from_date` with `id` behind it) and refuses one it did not write or one handed back under another `sort` with the same words (`readCursor` in `src/common/paging.ts`, called by both services). The indexes are the difference: none of them is partial — every status is readable, so nothing narrows this table the way `deleted_at IS NULL` narrows the listings — which is why they are declared with `@@index` on the model instead of in a raw-SQL migration. Two per scope that gets one, `(created_at DESC, id DESC)` and `(from_date DESC, id DESC)`, each again behind `guest_id`; the owner's scope narrows by `listings.owner_id` and therefore gets none, because no index of `bookings` can hold that filter and this ordering at once, and what bounds it is the owner's own listings rather than the site.
- **A filter narrows a scope and can never widen it, and the `AND` in `BookingRepository.findPage` is what makes that true.** The scope, the filters and the cursor go into `where` as three conditions of one `AND` rather than being spread into one object: `guestId` is both a scope and a filter, and spread the filter would replace the scope — a guest asking for `?guestId=` of somebody else would be handed their stays. Every one of the three has to hold, so the worst a filter can do is return nothing.
- **The ordering is the client's, out of a closed set** (`sort` in `listingQuerySchema`: `newest`, `oldest`, `priceAsc`, `priceDesc`). Four values rather than a field plus a direction, because the two are not independent: **the tiebreaker follows the direction of the key**, so `price ASC, id ASC` and `price DESC, id DESC` are exact reverses and one btree read both ways answers both — two columns disagreeing about direction would need an index apiece. That is why there are two indexes and not four, and why `oldest` needed no migration of its own. The switches in `catalogue-cursor.ts` and `afterCursor` are exhaustive, so a fifth sort stops compiling in every place that has to know about it — `ORDER_BY`, the cursor, and the migration it needs.
- **A cursor names a place in one ordering and in no other**, so it carries the `sort` it was issued under and `ListingService.readCursor` refuses it against another with a `400` of its own words. Reading it under a different sort would compare a price against a timestamp, and the rows after it would be a page of neither list; changing what the catalogue is ordered by starts the pages again, which is what dropping the cursor does.
- **The cursor's `where` says the key twice, and the redundant half is the one the index uses.** `key > X OR (key = X AND id > Y)` is the whole truth about where a page starts, but Postgres reads no start position out of an `OR`: it takes the index for the `ORDER BY`, walks it from the top and discards everything before the cursor with a filter, so a page deep in the catalogue costs what an offset costs — the one thing a keyset page exists not to do. `afterCursor` therefore emits `key >= X` beside the `OR`, implied by it as a condition and decisive as an index condition; a row comparison `(key, id) > (X, Y)` would say both at once, and Prisma cannot spell one. That bound is also why the result is `AND`-ed into the query rather than spread into it: on a price-ordered page it narrows the same column `minPriceCents`/`maxPriceCents` narrow, and a merge would let the later key replace the earlier one and drop the filter from every page after the first.
- **A `where` may cross between two repositories; a row mapping may not.** The catalogue's date filter asks for listings against which no stay both holds its slot and overlaps the window, and it imports `holdsTheSlot` and `overlapping` from `booking-where.ts` rather than restating them — that way the catalogue and the transaction that refuses a booking cannot disagree about what "taken" means, and `holdsTheSlot` is written as the complement of `lapsedHolds` so those two cannot drift either. What does not cross is anything that turns a row into a contract type: the availability of one listing is a read over `bookings`, so it lives in `BookingRepository.findActiveRanges` and `ListingService` is given that repository, instead of a second place learning that dates are `@db.Date`.
- **A booking carries a summary of the listing it names** (`listingSummarySchema` — the title and the nightly price), and that read is deliberately not narrowed by `deleted_at`. It is the only thing on the API surface that resolves a retired listing: the row is kept so a stay can go on naming where it was, while `GET /listings/:id` answers `404` for it to everybody — that read is public and cached by URL on the frontend, so personalising it for whoever holds a stay is not available and would not be right. `toBooking` copies the two fields by name rather than spreading the row, because `findByIdWithListingOwner` selects the owner beside them for the authorization rules and it has no business in a response body.
- **The catalogue's three reading routes are `@Public()`** — the list, one listing and its availability. A catalogue nobody may see before signing up is not a catalogue, and the frontend caches those answers in a store keyed by URL and shared between visitors, so a read that needed a session could not be cached at all. Everything that writes to the catalogue stays behind the guard, and `GET /listings/mine` stays behind `@Roles(Role.USER)`: it is scoped to the caller, which is the opposite of public.
- **The trade is a guarantee the database no longer makes.** The row is still there, so the foreign key can no longer refuse a booking against a retired listing. Phase 4 closed that with the transaction in `BookingRepository.create`: it locks the listing row with `SELECT ... FOR UPDATE`, reads `deleted_at` under that lock, expires this listing's lapsed holds, refuses an overlap with an active stay, and inserts the hold — with the `EXCLUDE` constraint (below) as the backstop.
- The column stays out of `@repo/contracts`: retiring is how the storage answers "gone", and the API surface says it the ordinary way — absent from the lists, `404` by id.
- **`bookings.status` (`PENDING_PAYMENT | CONFIRMED | CANCELLED | EXPIRED`) and `expires_at`** are phase 4's. A booking is created a `PENDING_PAYMENT` hold with `expires_at = now + 15 min`; only `PENDING_PAYMENT` and `CONFIRMED` are "active" — the set `ACTIVE_STATUSES` in `booking/domain/booking-status.ts`, which the overlap check narrows to and the `EXCLUDE` constraint filters on. `DELETE /bookings/:id` moves the row to `CANCELLED` rather than deleting it (phase 6 refunds against the record). `booking/domain/` holds the status set, the legal transitions and the date-range rules as pure functions — no Nest, no Prisma.
- **"Active" is a rule about the slot, not about who may read a row.** The reads of `BookingRepository` are not narrowed by status: a cancelled or expired stay keeps answering the people who could always read it, with `status` saying which of the four it is. That is what puts the field on the contract in the first place — narrowing the reads as well would leave two of its four values unobservable through the API, and a guest whose hold lapsed would be told their booking never existed. What stays narrowed is every rule about the slot: the overlap check inside `create`, and the `where` of `cancel`, which is why cancelling twice is still a `404`. `expires_at` is not cleared when a booking leaves `PENDING_PAYMENT` either — when a hold stopped holding is what a refund asks about, and `status` already says that it did.
- **Hold expiry is three writes of one condition, and `lapsedHolds(now)` in `booking-where.ts` is that condition** — `PENDING_PAYMENT` with a deadline at or before now, written once so the boundary cannot drift between the three callers.
- **`bookings_no_overlap` is an `EXCLUDE` constraint** (`btree_gist`, `daterange(from, to, '[)')`, `WHERE status IN ('PENDING_PAYMENT','CONFIRMED')`) — the last line of defence against a double booking, applied by a hand-written raw-SQL migration because Prisma cannot express it. The half-open range keeps back-to-back stays legal, matching the strict inequalities of the in-transaction overlap check. It surfaces as SQLSTATE `23P01`, read by `isExclusionViolation`.
- **Hold expiry has three halves, and the third one is why the other two may fail.** `BookingExpiryQueue.scheduleExpiry` puts a job in Redis for `expires_at` and `BookingExpiryProcessor` runs `BookingRepository.expireHold` on it (through `BookingService.releaseHold`, which tells both sides) — that is the precise release. The `updateManyAndReturn` at the top of `create`'s transaction is the lazy one, and it only ever looks at the listing being booked. Behind both is a **repeatable sweep**: a job scheduler (`SWEEP_INTERVAL_MS`, one minute) whose job runs `expireLapsedHolds` over every listing. It is not redundancy for its own sake — the queue has no volume under it, so a Redis restart drops every scheduled job, and without the sweep a hold on a listing nobody books again would keep its slot forever. That is also what lets `scheduleExpiry` and `cancelExpiry` swallow their failures: by the time either runs the booking is committed, so raising would answer an existing booking with a `500`, and the worst a lost job costs is up to a minute of delay. Redis (`REDIS_URL`, no fallback) is a service in docker-compose, pinned to `maxmemory-policy noeviction` because BullMQ requires it.
- **A search by a part of a column is a trigram index** (`pg_trgm`, GIN): `users.email`, `users.name`, `listings.title` and `listings.city`, which the filters of `GET /users`, the lookups of `/lookups` and the `city` filter of `GET /listings` read with `ILIKE`. The account list and admin account lookups use parameterized SQL with `email::text ILIKE` so PostgreSQL can use the text trigram index on the `citext` column. Unlike the partial indexes above, Prisma can spell these (`@@index([title(ops: raw("gin_trgm_ops"))], type: Gin)`), so they are declared on the models; the extension is not, because Prisma no longer manages extensions, and is created by the migration that introduced the first of them. The contract's floor of three characters on a lookup and on the catalogue's city is one trigram — the shortest search the index can answer.
- **A listing's place is a city and a country code, both required.** `citySchema` and `countrySchema` in `@repo/contracts` decide what is taken — a city trimmed and NFC-normalized, a country upper-cased and checked against `COUNTRY_CODES` — and `listings_country_code_format` (a raw-SQL `CHECK`) holds the column to two upper-case letters for the writes around the API, for the reason the price ceiling has one; which codes exist is the contract's list alone, since Postgres has none a `CHECK` could read. A response carries the stored code unchecked against the list (`storedCountrySchema`), as a zone is. `GET /listings` filters by `city` — any part of it, regardless of case, through `escapeLike` and `listings_city_trgm_idx` — and by `country`, whole.
- **A listing's street address is required and private** (`listings.address`, `jsonb NOT NULL`; every `POST /listings` names one and a `PATCH` can leave it out to keep it). The owner and admins read it with the location locks through `GET /listings/:id/edit` (`no-store`). Admins can read retired listings there and send an address-only `PATCH`, optionally with `expectedUpdatedAt`. The public catalogue and owner edit form still exclude retired listings.
- **The exact point is part of the address; the public point is drawn from it.** `latitude` and `longitude` are required in `listingAddressSchema`, so every rule that guards the address guards them too. Public reads carry `location` instead (`listings.map_latitude`/`map_longitude`, `listings_map_point_within_globe`, `listings_map_point_idx`): `approximateLocation` (`src/listing/domain/`) draws it uniformly from the disc of `APPROXIMATE_LOCATION_RADIUS_M` around the exact point. `ListingRepository` draws it on create, and on an update only when the stored point no longer covers the new exact one (`keepsPublishedPoint`, read under the row lock): an edit that keeps the coordinates or nudges them within the circle keeps the point, since each redraw would be another sample of nearly the same place. The service never sees a point. Never drawn per read: fresh points on every read would average out to the address.
- **A booking locks its place and uses the address for its own stay.** A pending or previously paid booking fixes the listing's city and country. A pending request or confirmed stay that has not ended early and whose local checkout day has not passed still uses the listing address. Only an admin can correct that address while such a stay exists. Before a change replaces the listing address or place, the transaction saves the previous address in `bookings.completed_address` on every stay of the listing that is no longer ahead and has none saved yet. An admin's change of the address alone is a correction of the same property and saves nothing: the stays still reading the listing, past ones included, take the corrected address, while one saved by an earlier change keeps it. That covers completed and ended-early stays, and also cancelled, expired and lapsed ones, which hosts and admins still read and whose city and country an unpaid hold does not lock. The booking detail reads the stay and its saved or current address in one `REPEATABLE READ` snapshot. Guests see it on confirmed stays, including past trips. Hosts and admins see it on any stay. A city or country change needs an explicit address (`LISTING_ADDRESS_CONFIRMATION_REQUIRED`, `400`).
- **An address correction commits with its notifications.** Booking creation and location edits lock the same listing row. Address corrections lock the active booking rows so a racing payment either confirms in time to get a notice or starts with the corrected address. The same transaction records the guest and owner notices and their delivery tasks, and publishes live events after commit. For an admin's correction, the owner recipient lock precedes the listing lock to follow the order used by account erasure.
- **A `PATCH` of a listing can name the version it was made against** (`expectedUpdatedAt`, the `updatedAt` the caller read — optimistic concurrency, an `If-Match` in the body) and is refused with `409` `LISTING_CHANGED` when the row was saved since, read under the same `FOR UPDATE` lock as the address check. The edit form always sends it: it submits every field, so without it the later of two saves would silently undo the earlier — a stale copy of the address kept by the "keep the address" switch included. Left out, the last save wins. `@updatedAt` stamps the row on every save, prices included (the explicit `updatedAt` beside them), and retiring sets `deleted_at`. Only an admin's address-only save may read that listing under the lock.
- **A lookup answers with the rows its filter can match for the caller**, never the whole table: the owners of what is on offer, the hosts of every stay (retired listings included — a stay outlives its listing, so the payments screen's `?hostId=` needs the host `owners` no longer offers), and the guests and listings of the stays the caller may read — the scope of `GET /bookings`, written once as `againstListingsOf` in `booking-where.ts` and read by both. The listings it offers include retired ones (see `STILL_OFFERED` above). A `q` that parses as a uuid is matched against the id alone and whole — nobody remembers a part of one. An account is offered by its `name`, which is not unique, so an admin's lookup also matches the address and hands it back as `hint`; a host's lookup of their guests matches the name alone and answers `hint: null`, because a guest's address is not the host's to read. `LookupRepository` reads `users` and `listings` directly and shares the host scope with the booking repository.
- **A review is about a stay, and `kind` is who wrote it** (`LISTING` — the guest, about the place; `GUEST` — the host, about the guest). So `reviews` has neither an author nor a listing or guest column: the booking names both people, the two lists join through it (`booking.listing_id`, `booking.guest_id`, both indexed on `bookings`), and `@@unique([bookingId, kind])` is both the one-per-side rule and the seek of the join. Both halves go by the rows alone: the guest's is written by the stay's guest, the host's by whoever owns the listing — hosting is owning a listing, not a role. A stay at a listing retired since is still reviewable on both sides, deliberately: the stay happened. The guest's half then waits unread — `GET /listings/:id/reviews` answers `404` for a retired listing — and counts again if the listing is ever offered again. What the join costs is bounded by the stays of one listing or one guest — the trade the owner's scope of `GET /bookings` already makes. The rule for when a stay opens is `isReviewable` in `@repo/contracts` (`CONFIRMED`, and the check-out day reached, UTC, or the stay ended early — `ended_early_at`, the guest on their way out), read by the service and by the card that offers the form. A second review of one half is the unique key's `P2002`, not a read first, because two submits race. The rating's bounds are a raw-SQL `CHECK` (`reviews_rating_within_contract`) beside the contract's, for the reason the price ceiling has one. Reviews cascade with their booking; nothing in the API deletes a booking — erasing an account keeps its stays — so that is the cleanups alone.
- **The host's half is not public.** `GET /guests/:id/reviews` answers the guest themselves, an admin, and any user the guest has a live hold or a confirmed stay with as a host — `BookingRepository.hasStayedWith`, `holdsTheSlot` over the `againstListingsOf` scope of the owner's page of stays — and `404` to everybody else, for the reason a booking does. A cancelled, expired or lapsed request grants nothing: having asked once is not a standing licence to read a guest's record, so the owner's page can show a stay whose guest's reviews it no longer opens. The guest's half is `@Public()` and widened by `CATALOGUE_READS`, because the frontend caches it beside the listing.
- **A conversation is one thread per guest and listing** (`@@unique([listingId, guestId])`), and its host is never stored: it is read through `listings.owner_id`, so every rule about a thread names the same person every other rule about that listing does. Only a `USER` starts one (`POST /conversations`, an upsert that Prisma issues as one `INSERT ... ON CONFLICT DO UPDATE`, so a second first message, concurrent or not, continues the thread — which holds only while its `update` is non-empty: an empty one becomes a `SELECT` and an `INSERT`, and a concurrent first message fails with `P2002`), either side replies, and a side is decided by the account (`ConversationService.sideOf`) rather than the role; anybody else gets a `404`, for the reason a booking does. A thread one of whose people erased their account takes no new message (`closed`, `409` `CONVERSATION_CLOSED` — "Deleting an account" above). The list follows the same rule, and unlike the stays it has no `side`: `GET /conversations` answers every thread the account is a side of, the ones it started as a guest and the ones about its listings, together. The two halves are two keyset reads merged in `findPageFor`, never one `guest_id = $1 OR listings.owner_id = $1`: Postgres seeks no index through an `OR` that crosses into another table, so that query scans every thread on the site (25 ms at 520k threads for a guest with seven, against 0.05 ms for the guest half alone). The listing is read narrowed by `STILL_OFFERED` when a thread starts — the fourth query over `listings` outside its class — and not afterwards: a thread outlives a retired listing the way a stay does, so `conversations` restricts its listing and `resetDatabase`/the seed delete it before the listings. Messages say which side wrote them (`GUEST`/`HOST`); the thread carries both people's `name` — the host's read through the listing — and neither address, the rule a host's lookup of their guests follows too. `last_message_at` is denormalised onto the thread because it is the key of the list's keyset, written in the same transaction as the message and from the same moment; `last_message_body` and `last_message_sender` sit beside it because the list shows the newest message on every card, and reading it through the relation with `take: 1` loads every message of every thread on the page — Prisma applies a nested `take` in memory when there are several parents. **A message locks its thread** (`SELECT ... FOR UPDATE` in `appendIn`) and takes its moment only after the lock, at least a millisecond past the thread's newest message — so the messages of one thread are strictly ordered by commit, and a reply whose clock read came first but whose commit came second cannot set `last_message_at` back past the other side's message, which would mark that message read and break the cursor written from it. Each side has its own read marker (`guest_read_at`, `host_read_at`), which sending stamps for the sender, and `unread` is "the newest message is later than my marker". Marking read is its own `POST`, not a side effect of a `GET`, and it carries `upTo` — the newest message the screen showed — rather than stamping the moment it arrives: a message written between the render and the request stays news. The marker only moves forwards and never past the thread's newest message.
- **A notification is a row first and an event second.** `notifications` holds the record — `type` plus a `jsonb` `data` that is one value of `notificationContentSchema`, parsed back against the contract by `toNotification` because nothing in the database holds the column to its type. The data is a copy of what was true at the time (a title, the dates), not a key resolved on read, which is why there is no foreign key to the booking or the review; the row cascades with its recipient. The feed is a keyset page over `(user_id, created_at DESC, id DESC)`, and the unread count has a partial index on `read_at IS NULL` in the migration's raw SQL. Every query is scoped by `user_id`, the writes by id included, so somebody else's id is a `404` without a read first.
- **`NotificationService.notify` never throws**, for the reason `scheduleExpiry` does not: it announces a write another module has already committed. The callers are `BookingService` (a hold → the host; a lapsed hold → both sides), `BookingCancellationService` (a cancellation → both sides except the canceller), `BookingEarlyEndService` (a stay ended early → both sides except whoever ended it) and `ReviewService` (a review → the side it is about). **A lapsed hold is told about by whichever of the three paths released it**: each is an `updateManyAndReturn` that reads back the rows it flipped (`ReleasedHold` — the stay as a notice copies it, the guest and the listing's owner), so of two paths racing over one hold only the one whose `UPDATE` matched it hears about it, and the notice cannot go out twice. The lazy path hands them back from `create` (`CreatedBooking.released`) and a refused booking rolls the release back with it, so nobody is told about a hold that is still pending. `BookingExpiryProcessor` goes through `BookingService.releaseHold`/`releaseLapsedHolds` rather than the repository for that reason. Nobody let a lapsed hold go on purpose, so both sides hear (`BOOKING_EXPIRED` with `recipient`); the two are always different people, because nobody may book their own listing. On the lazy path the release's notices are written before the new hold's, because the feed is ordered by when a notice was written and the release came first. **The notice is at most once, never at least once**: the flip commits before the notices are written, so a process that dies between the two loses them, and no later run repeats them — the `UPDATE` that would have to has nothing left to match. Every `notify` makes that trade, but a cancellation at least has the canceller who knows; nobody knows of a lapse unless told. An outbox written in the transaction of the flip is what would close it, and it is not built.
- **The stream (`GET /events`) is Server-Sent Events, and it is the only live channel to an open tab** (Web Push, below, reaches a browser with none open). SSE rather than WebSockets because it is plain HTTP: it goes through the frontend's BFF and carries the session cookie like any other request, and everything a browser says still goes through the ordinary routes. `RealtimeService` fans events out over Redis pub/sub — one channel per account, subscribed while any connection of that account is open on this instance — because the instance that writes a notice is not necessarily the one holding the connection. Delivery is best effort: each connection opens with a `sync` carrying the counts — read only once Redis has confirmed the channel, so nothing falls between the two — and every event carries the absolute count rather than a delta, so a missed event is repaired by the next one. Every count of an account — the unread notices and the unread threads, together — is taken by `countUnreadOf` (`src/unread/unread.repository.ts`) under a per-account advisory lock (`pg_advisory_xact_lock`) in the same transaction as the write before it, and carries the database clock read under that lock as `unreadRevision`: two requests publish in whatever order Redis receives them, and the revision is what lets a client keep the newer count. A subscribe that fails ends the streams waiting on it, and the channel is forgotten, so the browser's reconnect subscribes again. A publish gives up after a second (`commandTimeout`), so a silent Redis cannot hold a request whose write has committed. The controller closes a stream after five minutes (`STREAM_LIFETIME_MS`): the guard reads the token once, at connect, and the reconnect is what applies a block or an expiry to an open tab. A comment line every 25 seconds keeps proxies from taking the stream for idle. `RealtimeService.closing` ends every stream in `onModuleDestroy`, which Nest runs before it closes the HTTP server — otherwise Express would wait for each open stream to reach its five minutes, on every deploy and every restart under `--watch`. `RealtimeService` closes its connections with `disconnect`, not `quit` — a `QUIT` queued behind a handshake keeps Jest from exiting.
- **The messages between users join the same stream.** `ConversationService` publishes `message.created` to both sides of the thread (the first message of a new one included) and `conversation.read` to the reader when a marker moved; every event, notices' included, carries `unreadNotifications` and `unreadConversations` with one `unreadRevision`. So every write that moves either count counts both: `ConversationRepository.append`, `start` and `markRead` call `countUnreadOf` inside their transactions, after the thread's row lock — the order every caller keeps, and several accounts are locked sorted by id, so two messages crossing between the same two people cannot deadlock. A thread is unread for a side while `last_message_at` is later than that side's marker, counted in two halves for the reason `findPageFor` reads two. A message is **not** a `notify`: the thread holds its own unread state, and a notice per message would bury the bookings and reviews on the bell. The notification routes still answer `{ unread, revision }` — the bell's half, on the same revision sequence. `EventsController` reads the opening `sync` through `UnreadService.count`, like any controller through its service. The count after the lock is one statement (two subqueries for the threads, one for the notices, and the clock), not one before the lock: under `READ COMMITTED` a statement that waited for the lock would read the snapshot from before the commit it waited for.
- **Push is a third road for the same news, and the record decides what it says** (`src/push/`, split into `domain/`, `application/`, `infrastructure/` and `presentation/` like `mail`: several entry points — the routes, the relay, two kinds of job — over one set of rules, and two external worlds, Postgres and the push services). `push_subscriptions` holds one row per browser, keyed by the canonical push service URL. Subscribing again for the same account updates the keys and keeps the id, and so does a browser-managed replacement, which must name an endpoint owned by the caller and moves that row to the new endpoint — the tasks already written name the id. The authenticated status endpoint checks ownership of a supplied endpoint. The endpoint hash survives removal, with the account it was last attempted or registered for (`push_endpoint_holds.user_id`), until previously sent pushes at the provider have expired; meanwhile another account must create a fresh browser subscription (`409 PUSH_SUBSCRIPTION_REUSE`), and the same account may take the endpoint back. Registrations lock the endpoint and the account and trim to `MAX_PUSH_SUBSCRIPTIONS`, oldest first. Subscription and preference writes check that the account is active under a row lock. The endpoint is user input the API posts to, so `pushSubscriptionSchema` takes only the push services' hosts (`isPushServiceEndpoint` in `@repo/contracts`) — anything else would be a request to a host of the caller's choosing. Push is off unless all three `VAPID_*` variables are set (`pushGateway()`; a partial configuration or mismatched keys stop the boot): `GET /push/config` then answers `publicKey: null`, a subscription is `503` `PUSH_NOT_CONFIGURED`, and a task finishes as `off`. The e2e specs push through `InMemoryPushGateway`, whose `script` queues answers per endpoint.
- **A push is delivered at least once, and Postgres is the schedule.** `NotificationRepository.create` and `appendIn` write a `push_tasks` row in their own transaction (`recordPushTask`, beside `recordMailTask`), with a snapshot of the account's current subscription ids, and with no foreign key to `users`, for the reason `mail_outbox` has none; nothing calls `PushModule`, which exports nothing. A row is due when `available_at` and any queue lease have passed. `PushOutboxRelay` claims due tasks and deliveries every second with `FOR UPDATE SKIP LOCKED` and sets a 30-second `leased_until`. It claims nothing while the producer's connection is not ready (`PushJobs.accepting`), so an outage leases no rows and is logged once by the queue's `error` listener, and it queues one job per row and schedule generation through a fail-fast Redis producer. Every moment push writes or compares is the database's clock read as UTC — in SQL, or read once inside the deciding transaction by `databaseNow` (`infrastructure/database-clock.ts`); the worker compares none of its own, hands the outbox durations rather than moments (`retryDelay`, `throttlePause`), counts the push's remaining lifetime down from the reservation on its monotonic clock, and checks only the generation, which every new schedule — a retry, a postponement, a lease after an attempt — bumps. A job lost by Redis can be queued again when its lease expires. `PushDispatcher.dispatch` reads the notice or the message again (a notice read meanwhile, a message its recipient's marker has passed, or news a day old — `PUSH_LIFETIME_HOURS`, including any time the provider retains it — finish as `read` / `stale`), and calls `fanOut`. With the recipient row locked, `fanOut` reads current preferences and applies `decide` from `domain/push-policy.ts` (a muted group → `muted`; quiet hours → deferred until their end or the push expiry). It writes one `push_deliveries` row per browser from the snapshot that is still subscribed to the active account (`untargeted` with none). The delivery id is its `receipt`. A task that throws is counted (`failures`, `last_error`) and set aside as `failed` after `MAX_TASK_FAILURES`. `startAttempt` locks the recipient row and rechecks the unread state, muted groups, quiet hours and expiry before each attempt. It enforces the attempt cap even after an interrupted worker. Settings writes lock the same row. Changing the quiet window wakes tasks and deliveries held for quiet hours, while provider retries keep their schedules. Under a per-account advisory lock, it reserves a slot against the current hourly limit for each distinct task attempted in the rolling hour. Deliveries and retries from the same task share that slot, and an attempt after the slot expires needs a fresh one. A delivery above the limit is `skipped`, and a task that never obtained a slot is `limited`. If the push expires while the reservation commits, the worker returns the unused attempt and updates the task’s hourly accounting from its deliveries. The gateway receives the remaining TTL and cancels the HTTP request if its ten-second deadline elapses. The push service's answer decides the outcome (`outcomeOf` in `web-push.gateway.ts`): `201` → `sent`, `404`/`410` → `gone` and the browser's row deleted, `403` → `rejected` with the row kept and an error logged — the push services' answer to a subscription made with another VAPID key, which a key rotation leaves behind, but also to a subject or a server clock they all refuse alike — until the browser has answered nothing but `403` for `PUSH_FORBIDDEN_GRACE_HOURS` (a push taken since, or a renewal of its keys, starts the count again; `forbidDelivery`), then `gone`, `429` → the try is given back, its place in the hourly limit with it, and new attempts to that endpoint wait until `Retry-After` (`throttlePause`: at least thirty seconds, at most a push's lifetime), another `4xx` → `rejected`, a `5xx` or no answer → due again after `retryDelay` (15 s × 4ⁿ) until `MAX_DELIVERY_ATTEMPTS`, then `failed`; the HTTP status stays on the row (`response_status`). A browser gone since dispatch is `gone`, a delivery past the push's lifetime `expired`, and one suppressed by the unread or preference check `skipped`. A request the gateway cannot build (signing, encryption) is `rejected` rather than tried again. A notice is worded by `describeNotification` like the bell and the email (payment failures say where to look for diagnostics), its line cut to 160 characters as a message's is, so a long cancellation reason cannot take a push past Web Push's four kilobytes; a message by `messagePush`, tagged by its thread and stamped with the message creation time so a late arrival cannot replace a newer notification. The worker builds the wire payload from the current source and the delivery id. Delivery rows avoid copying message excerpts or sender names. The relay deletes tasks finished over 30 days ago, their deliveries with them, once an hour, a thousand per statement over `push_tasks_finished_idx` (partial, on the finished rows).
- **The account decides how it is pushed to, and the browser says what arrived.** `push_preferences` (one row per account, none = `DEFAULT_PUSH_PREFERENCES`, the contract's bounds repeated as `CHECK`s for the writes around the API) holds the muted `PushGroup`s — `pushGroupOf` maps every notice type, exhaustively, and a message is `messages` — the quiet hours as minutes after midnight in the zone of the browser that last edited the window, and the hourly limit. `GET /push/settings` returns the complete preferences. `PATCH /push/settings` uses `pushPreferencesPatchSchema` and merges the supplied fields and group toggles under the account lock. Preferences are saved whether or not push is configured. `POST /push/receipts` is `@Public()`: the service worker posts `received` and `clicked` with the delivery's id whether or not the session it subscribed under is still open, the random uuid is the whole credential, an unknown id is answered the same `204`, and each moment is stamped once (`received_at`, `clicked_at`). The erasure deletes the account's subscriptions, preferences and tasks; changing the password or email and resetting the password delete its subscriptions with its refresh tokens (`revokeCredentials` in `account-mail.repository.ts`), so a browser subscribed under a stolen session stops being pushed to, and the owner's browsers subscribe again from the profile.
- **A waitlist entry is a wish, not a claim, and the API never books for a waiter.** A booking is a 15-minute hold its guest has to pay; taken for somebody who is not looking it would lapse, keep the nights off the calendar meanwhile, and send a second round of notices. So `waitlist_entries` holds nothing — neither the overlap check nor the `EXCLUDE` constraint reads it — and when nights stop being held they are handed to `WaitlistService.announceFreed` on every path that frees them: a cancellation (`BookingCancellationService`), an early end (`BookingEarlyEndService`, the nights after the new check-out) and all three expiry paths (`BookingService`) (the lazy one inside `create` only after the new hold is in, so nights it took back are news to nobody). Every entry on that listing whose nights overlap the freed ones and whose **whole** range no stay now holds (`holdsTheSlot`, imported from `booking-where.ts` like the catalogue does) is deleted and its owner told — all of them at once, `WAITLIST_AVAILABLE`, and the first to book takes the nights. That is two reads whatever the number of waiters — the candidates, then every stay holding a night in the span they cover — and one `DELETE ... RETURNING` for the claim. The `DELETE` comes before the notice and only the call it matched tells anybody, so two releases racing over one entry tell one person once: at most once, the trade every `notify` makes, and `announceFreed` never throws for the same reason. `join` locks the listing row (`FOR UPDATE`, the lock `create` takes) so its "are these nights held" read cannot interleave with a booking, and then the caller's own row, which serialises two joins of one account so the cap (`MAX_WAITLIST_ENTRIES`) and the duplicate check count what the other wrote; joining twice answers the entry already there. Free nights are a `409` — the answer to them is booking — and the only one: a full list and a range only the caller's own stays hold are a `403` (`WAITLIST_FULL`, `WAITLIST_NIGHTS_HELD_BY_YOU`), and the frontend reads its calendar as stale on `NIGHTS_AVAILABLE` alone. The cap counts what `GET /waitlist` shows, entries on a listing still offered. A cancellation and a lapsing hold do not take the listing lock, so one can commit and announce between `join`'s read and its commit; `WaitlistService.join` therefore announces the joined range once more after the commit, and a release is either visible to that read or its own announcement sees the entry. An entry whose check-in day has ended where its listing is (`check_in_day_ends_at`, written by `join` off the zone it reads under the lock) is left out of every read, told about by no release and deleted at the owner's next join; the demand pages also bound `from` by `earliestToday`, implied by that and seekable by their index. **The other side of the list is `GET /waitlist/demand`**, a keyset page scoped by the role the way `GET /bookings` is (`WaitlistService.demandFor`, the same exhaustive switch): a user is answered the entries on their own listings, an admin every entry, both still ahead and on a listing still offered. Only the admin's carries `waiter` (the id and the name); a host's is `null`, because a waiter has taken nothing from the host yet and a booking is what introduces a guest. Its two orderings (`checkInAsc`, the default, and `newest`) have an index apiece on the table; the host's scope narrows through `listings.owner_id` and gets none, the trade the owner's page of stays makes. `WaitlistModule` imports nothing of `BookingModule`, which is what lets `BookingModule` import it. The entries cascade with their listing and their user, so `resetDatabase` and the seed need no line for them.
- A model change means a migration (`db:migrate`), and the migration files are committed.
- `db:migrate` is `prisma migrate dev` and belongs to a developer machine only — it can decide to reset the database. A deployed environment runs `db:deploy` (`prisma migrate deploy`), which only applies what is already committed; that is what `.railway/railway.ts` hangs on `preDeploy`.
- **Resetting the local dev database during a migration is allowed.** When `db:migrate` asks for a reset — drift, an applied migration edited after the fact — accept it (or run `pnpm --filter @repo/api exec prisma migrate reset`) and follow with `db:seed`; the local data is demo data the seed writes back. Do not work around the prompt with `migrate diff` plus `db:deploy`. This holds for the database the root `.env` points at on a developer machine only, never for a deployed one.
- **Under Claude Code the reset needs the user's explicit consent, every time.** Prisma detects an AI agent through the environment and refuses `migrate reset` (and a `migrate dev` that wants one). A command the user types with `!` runs in the same session environment, so handing the command back to them does not get around it. Ask first — through the structured question tool where there is one — and say four things: the exact command, why it is needed (a migration edited or added), that every row in the database is destroyed, and which database it is (the `POSTGRES_*` one from docker-compose on `localhost`, a development database, never a deployed one). Only after a clear "yes" rerun it with `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` set to the user's answer verbatim, then `db:seed`. Permission given for one reset does not cover the next.
- Prisma 7 dropped the automatic steps of v6: neither `migrate dev` nor `migrate reset` runs the seed script, and `migrate dev` no longer regenerates the client. So a schema change is `db:migrate` + `db:generate`, and a recreated database is `db:migrate` + `db:seed`.

Generate scaffolding through the Nest CLI rather than by hand:

```sh
pnpm --filter @repo/api exec nest g module booking
pnpm --filter @repo/api exec nest g controller booking
pnpm --filter @repo/api exec nest g service booking
```

## Code rules

- Dependencies come through constructor injection (`constructor(private readonly bookingService: BookingService)`). No manual `new` for providers.
- **An injected name is its type in camelCase** — `bookingService`, `prismaService`, `jwtService`, `userRepository`, `refreshTokenRepository`, `authConfig`. Not a shortening (`svc`, `prisma`, `jwt`, `config`) and not the collection a repository stands for (`users`, `refreshTokens`): at the call site the suffix is what says which layer is being addressed, and `this.refreshTokenRepository.rotate(...)` next to `this.tokenService.issuePair(...)` needs no second look to tell storage from signing. The rule covers injected constructor parameters that are not fields (`JwtStrategy`) and the doubles that stand in for them in a spec, so one collaborator reads the same everywhere.
- The controller stays thin: parse the request, call the service, return the result. Business logic lives in services.
- Input is validated by the `@repo/contracts` schemas through `nestjs-zod`. The schema is written in the contracts package, and only a DTO wrapper stays in `apps/api`:

```ts
// apps/api/src/booking/dto/booking.dto.ts
export class CreateBookingDto extends createZodDto(createBookingSchema) {}
```

The class is needed because Nest takes the metatype of the parameter from the runtime — an interface does not work here. The global `ZodValidationPipe` is already wired through `APP_PIPE` in `app.module.ts`, so per-route `@UsePipes` are unnecessary.

- A response never uses a DTO class as its TypeScript type — the controller keeps returning the contract type (`Promise<Booking>`, `Promise<Listing[]>`), because a return type is erased at compile time and documents nothing to Swagger. Where a response is worth documenting in `/docs`, the same `createZodDto` wrapper exists in the module's `dto/*.dto.ts` (`BookingDto`, `ListingDto`, `UserDto`) purely to be handed to `@ApiOkResponse`/`@ApiCreatedResponse`/`@ApiOkResponse({ isArray: true })`; the error body a service can throw (404/409/…) is documented the same way against `ApiErrorDto` (`src/common/dto/api-error.dto.ts`, wrapping `apiErrorSchema`). `@Roles()` already carries its own `ApiForbiddenResponse` — a route only adds the exceptions its own service throws. The exception is a route whose service throws `403` as well: a guard refusing the role and a service refusing the row are one status with two reasons. Nest joins the descriptions of the two decorators rather than letting one replace the other, so the handler adds only the reason `@Roles` does not know about (`NOT_YOUR_LISTING` in `listing.controller.ts`) — repeating the role there would read back doubled. Decorators apply bottom-up and a reordering would drop a half silently, which is why `e2e/specs/openapi.e2e-spec.ts` asserts that both survive. The joining only happens on one target: `@Roles` on the **class** and an `ApiForbiddenResponse` on the **method** are merged per status as `{ ...class, ...method }`, so the method's 403 replaces the class's whole and has to restate the role itself (`PATCH /users/:id`).
- Do not use `class-validator` and `class-transformer`: their decorators are not reused by the frontend, and the contract drifts apart.
- Format rules and relations between fields (including cross-field ones, such as "check-out after check-in" and "check-in not in the past") live in the contract schema. What stays in the service is what requires state: checks against other bookings, permissions, the database.
- A rule that reads the clock makes the schema time-dependent, and the fixtures with it: `createBookingSchema` refuses a check-in before the earliest today of any zone (`earliestToday`, UTC−12) and `BookingRepository.create` one before the listing's own (`isCheckInDayPast`), so every date an e2e spec or the seed books is derived from the day it runs (`e2e/support/dates.ts`, `inDays` in `prisma/seed.ts`) rather than written down. A literal date in a fixture passes until it arrives and fails every run after.
- Errors go through the built-in Nest exceptions (`NotFoundException`, `BadRequestException`), not through a manual `res.status(...)`.
- **A refusal carries a stable `code` beside its sentence.** The exception is still Nest's own class, built through `apiException(NotFoundException, "BOOKING_NOT_FOUND", message, params?)` (`src/common/api-exception.ts`); the code is one of `ERROR_CODES` in `@repo/contracts`, so a code that list does not hold does not compile. A code names the rule that refused, not the status, and it never changes once shipped — the sentence may be reworded, which is why a client that words a refusal itself keys on the code. `params` holds what the rule knew (a limit, a date), never an id or anything that belongs only in a log. `ApiErrorFilter` (`APP_FILTER`, `src/common/api-error.filter.ts`) writes every `HttpException` as the contract's `ApiError`: it keeps the code an exception was given, gives one without a code the code of its status (`NOT_FOUND`, `TOO_MANY_REQUESTS`, …), and writes a failed validation as `VALIDATION_FAILED` with a `code` on each issue. A schema rule names its own through `rule(code, message, params?)` in `error`, which stamps the code onto the zod issue; an issue no rule claimed is `INVALID_INPUT`. A `:id` of a path is checked by `ParseIdPipe` (`src/common/parse-id.pipe.ts`), a `ParseUUIDPipe` that answers `INVALID_ID`; a count in `params` needs no unit, a quantity with one carries it in its name (`maximumCents`, `minimumBps`). Every slice is migrated, the `never` branch of an exhaustive role switch included (an unknown role in a stale token answers `ROLE_NOT_ALLOWED`, without `params`, since no role it names would be the right one); a bare `new XException("...")` added later still works, answering with its status's code. A refusal several slices raise is built once: `listingNotFound` (`src/listing/listing-not-found.ts`) for every `LISTING_NOT_FOUND`, `bookingNotFound` for every `BOOKING_NOT_FOUND` a service throws itself (the set-aside retries hand theirs to `writeOrRefuse` as a code and a sentence), `session-errors.ts` for the session's. The e2e spec of a migrated route asserts the code beside the status, through `hasCode` and `issueCodesOf` of `e2e/support/api-error.ts`, both typed by `ErrorCode`. The filter catches everything, so `code` is on every non-2xx body: an `HttpException` as above, an `http-errors` error (the body parser's refusal of malformed JSON or an oversized body) under the code of its status, and anything else — a bug — as a bare `500` `INTERNAL_ERROR` that names nothing of what broke. A status with no code of its own in the filter's table answers `UNKNOWN_ERROR` rather than a neighbour's guess. Since it replaces Nest's default filter it also keeps that filter's logging: a 5xx that is not an `HttpException` is logged with its stack under `ExceptionsHandler`, a 4xx is not.

## Authentication

Written by hand, not taken from Auth.js: passwords through argon2, a JWT pair in httpOnly
cookies, refresh tokens rotated with reuse detection.

- **The guard is global.** `APP_GUARD` in `app.module.ts` closes every route; `@Public()`
  is what opens one (`/`, `/health`, `/auth/register`, `/auth/login`, `/auth/refresh`,
  `/auth/logout`). A new endpoint is therefore protected by default — the opposite order
  leaks data the first time a decorator is forgotten. `@Public()` also drops the OpenAPI
  security requirement `main.ts` declares document-wide, so `/docs` cannot disagree with
  the guard; that is why it is a composed decorator rather than a bare `SetMetadata`.
- **`ThrottlerGuard` is registered first**, ahead of `JwtAuthGuard` — guards run in
  registration order, and the limiter has to answer `429` before argon2 spends 64 MB on a
  password nobody asked it to check. 120 requests a minute per address API-wide, 10 on
  `/auth/register` and `/auth/login` (`@Throttle` on the handlers). The bucket key is
  `req.ip`, which is only the real client when `TRUST_PROXY` names how many
  `X-Forwarded-For` entries to believe — `main.ts` turns it into Express's `trust proxy`.
- **A route overrides that ceiling in whichever direction its own traffic needs**, and the
  `@Public()` reads — the three of the catalogue and a listing's reviews — are the case for
  widening it (`CATALOGUE_READS` in `src/common/throttle.ts`, 600 a minute, shared by both
  controllers). They are the only reads the frontend caches,
  and a cached read is served from that server rather than from a browser: it arrives here
  from one address with no `X-Forwarded-For` to bucket it by, so the default would be a
  ceiling on the whole site's cache misses rather than on one client. Forwarding the header
  is not the fix either — it would go into the Data Cache key and split the entry the cache
  exists to share. What still bounds the route is the contract: `limit` caps a page at 50
  rows and the availability window at a year. A route that stops being public stops needing
  the override, because a session buckets it by visitor again.
- **The tokens live in cookies only** and never appear in a response body. `access_token`
  is scoped to `/`, `refresh_token` to `/auth`, so a request to `/bookings` does not carry
  the credential that can mint new sessions. The attributes are assembled once in
  `auth.config.ts` and `res.clearCookie` has to repeat them, or the browser keeps the cookie.
- **Rotation.** Every `/auth/refresh` burns the token it was given and issues the next one
  in the same family. Only the SHA-256 of a token is stored (`refresh_tokens.token_hash`):
  it has to be looked up by equality, which a salted password hash cannot be. A token that
  comes back after it was already burned means a copy exists somewhere — the whole family
  is revoked and both sides have to log in again. Burning the old row and writing its
  successor is one transaction inside `RefreshTokenRepository.rotate`; a `false` from it is
  the lost race of two parallel refreshes, which fails that one request and spares the
  family. A failed refresh clears the cookies as well, or the client keeps retrying a
  credential that can never work again.
- **Spent rows are kept until they expire, then deleted.**
  `RefreshTokenRepository.deleteExpired` runs on login and after each rotation, scoped to
  one user and driven by `@@index([userId, expiresAt])`. It deletes by `expiresAt` only: a
  revoked row still has to be there to recognise a replay, which is the whole point of
  keeping it. It runs through `AuthService.sweepExpired`, which logs a failure instead of
  raising it: the session is already stored by then, and after a rotation the presented
  token is already burned — failing the request would lose a session the database considers
  open. Whatever the sweep missed goes at the next login or rotation of the same user.
- **Configuration comes from the environment** through `loadAuthConfig()`, provided under
  the `AUTH_CONFIG` token. There is no fallback secret: a missing `JWT_ACCESS_SECRET` stops
  the process at boot rather than shipping a key everyone knows.
- `JwtStrategy` checks the account's session version so password changes, password resets
  and email changes invalidate old access tokens on new requests. Each change increments
  the version and deletes old refresh tokens in one transaction. A signed-in password
  change requires the current password and a live refresh cookie, then creates a fresh
  session for the caller in that transaction; a spent cookie is a replay there as on
  `/auth/refresh` and revokes its family. After commit the new version closes older
  event streams. A stream also checks the stored version before each frame, including
  the heartbeat, to cover a missed Redis event. The token's role remains a snapshot until
  refresh, so routes that need the current role still read it.
- Passwords are hashed with **argon2id**; the answer to a wrong password and to an unknown
  address is the same, so the login form is not a list of registered users. It has to take
  the same time too — an unknown address is verified against a throwaway hash instead of
  returning early, because a 2 ms answer where a real one takes 30 ms says the same thing
  a different message would.
- `/auth/me` answers **401**, not 404, when the token is valid but its row is gone: that is
  an ended session rather than a missing resource. A blocked account is the same case
  (`UserRepository.findActiveById`).
- **Blocking ends every session at once and the access token within `JWT_ACCESS_TTL`.**
  `UserRepository.update` stamps `blocked_at` — only while it is empty, so two blocks at
  once keep the first moment — and deletes the account's refresh tokens in
  one transaction — the one write that reaches into `refresh_tokens` from outside
  `RefreshTokenRepository`, because the two halves are one decision. Login answers `403`
  only after the password verified, so the block is news only to the account's owner;
  `/auth/refresh` refuses a row whose account is blocked (a login that raced the block) and
  revokes its family. What is left is an access token, which `JwtStrategy` does not check
  against the row. Only a `USER` can be blocked — `UserRepository.update` writes only a
  row whose role is `USER`, the role in the `where` of the write, and answers an admin's
  account with `AdminAccountError` → `403`, so no admin can shut another out. A block is
  the admin's answer to an account that has to stop; erasing one is its owner's alone (below).
- **Deleting an account erases the person, not the history** (`DELETE /users/me`,
  `src/account/`). The row stays — the stays, the payments, the fees, the reviews and the
  threads point at it, and the other party's history is theirs too — and what identifies the
  person is scrubbed in one transaction (`AccountRepository.erase`): `deleted_at` stamped, the
  name `DELETED_USER_NAME` of the contract (so a thread, a stay and a lookup read "Deleted
  user"), the address `deleted-<id>@deleted.invalid` (`.invalid` receives no mail, and the real
  address is free for a new registration; `registerSchema` refuses any `.invalid` address,
  so nobody can hold the placeholder first and fail the erasure on the unique key), the hash argon2's own over random bytes, which
  nothing matches and a stray verify reads like any other; the refresh tokens, notifications
  and waitlist entries deleted; the listings retired as `DELETE /listings/:id` retires one.
  `stripe_account_id` and `payouts_enabled_at` stay — the provider's records are reconciled
  against the first, the application never closes a connected account, and a host's share
  still owed is paid to it after the erasure by the sweep as before, `setPayoutsEnabled`
  switching an erased row like any other when Stripe's news about the account arrives. Sign-in
  (`findByEmail`), refresh (`findByHash`) and `/auth/me` (`findActiveById`) read an erased
  account as none; `PATCH /users/:id` answers it `404`; `GET /users` shows it with `deletedAt`
  (`?status=DELETED`), `ACTIVE` and `BLOCKED` leaving it out; `notifyAdmins` skips an erased
  admin, and `notify` writes nothing to an erased account at all — a notice is a copy of what
  was true, a review's text or a listing's title, and new ones would go on keeping what the
  erasure deleted: `NotificationRepository.create` reads the recipient's row `FOR KEY SHARE`
  before the insert and answers `null` for one erased, so a notice racing the erasure either
  commits first and is deleted with the rest or waits and is dropped. **Only the owner asks, with the password typed again** (`deleteAccountSchema`): a
  wrong one is a `403` `PASSWORD_INCORRECT`, not the login's `401`, which the browser would
  read as a dead session; the route has the login's ceiling of ten a minute, since it answers
  a guess the same way. An admin has no such route for somebody else's account — the block is
  theirs — and **the last admin cannot erase theirs** (`LAST_ADMIN_CANNOT_DELETE`, `409`):
  admins' erasures queue on an advisory lock and count the others after it. **Refused while
  something is still open**, a `409` whose code is the first of `ACCOUNT_OPEN_MATTERS` open
  and whose `params.open` lists every one, in that order, with the sentences of
  `OPEN_MATTER_MESSAGES` — and `params.asGuest`/`params.asHost` which of them are open on
  each side of the account's stays, so the page links the half that holds each: a hold whatever its deadline (a payment can still confirm a lapsed
  one) or a confirmed stay whose check-out day has not come where the listing is (`stayDay`) and
  that was not ended early (`ended_early_at` — over, as `isReviewable` reads it), as a guest
  or a host; an open dispute on either side; a refund owed to the account as a guest, or
  one a bank sent back still unresolved — never a refund owed on a stay it hosted, which
  goes back to the guest without the host; a host's share no payout can reach once
  nobody can sign in to set one up — every share still to send while the host's payouts
  are off, one set aside (`payout_failed_at`) while they are on, read by `owedToHost` so
  that what a refund still owed to the guest leaves of it counts (`payoutOwed` skips such a
  stay until the refund is recorded); a share the sweep will
  pay holds nothing back, since a payout needs the connected account and not the person;
  a host fee still owed (`owedFeesWhere`). **The checks
  run under the money paths' own locks, in their order**: the host's fee lock first
  (`lockHostFees`, moved to `booking-where.ts` for this — nothing imports the payout module),
  then the account's row `FOR UPDATE`, then its listings still offered `FOR UPDATE` in id
  order. `BookingRepository.create` reads the guest's row `FOR KEY SHARE` after the listing's
  lock, `ListingRepository.create` the owner's, `ConversationRepository.start` the guest's
  after locking the listing `FOR SHARE` and refusing one's own listing (so a host's erasure,
  which retires it, and a plain retirement either commit before the `STILL_OFFERED` read or
  wait for the thread; the host's row is never locked there, since their erasure holds it
  while it waits for the listing, and a listing still offered under the lock already says
  the host is not erased), and the
  waitlist's `join` the waiter's `FOR UPDATE`, each refusing an erased one as an ended
  session (`401`): so a hold, a listing or a thread either commits before the erasure reads
  and refuses it, or waits for it and is refused — `e2e/specs/account.e2e-spec.ts` races them.
  **A thread with an erased account is closed** (`conversationSchema.closed`): it stays to
  read — the other side's history — and a reply (`appendIn`) reads both people's rows `FOR KEY SHARE`
  under the thread's lock and refuses a message to it (`ConversationClosedError` → `409`
  `CONVERSATION_CLOSED`), so a message racing the erasure commits first or is refused.
  `POST /payouts/account` reads no erased account (`findHolder`, `401` before Stripe is
  asked), and `attachAccount` writes into none, so an account Stripe opened while the
  erasure committed is closed like any other the column does not hold. What runs under a lease rather than a lock (a refund
  job, a settlement, a transfer) marks the row before it calls Stripe: a refund owed is read
  as open to its guest, a payout reserved is on its way and needs nobody.
  The access token an erased account still holds runs out within `JWT_ACCESS_TTL`, as a
  blocked one's does; the routes that would open something new refuse it meanwhile, the
  others — a review of a finished stay — land on the anonymous row. An erased admin's token claims `ADMIN` just as long, so the routes that read
  the caller's row again (below) take an erased admin for one gone: the waiver and the
  admin's refund answer `401`, a block `403`. A refund the bank sends back after the erasure
  (`refund.failed` days after the refund left) still lands in `refund_failures`, but the
  person it is owed to has no name or address left to reach: the admin who resolves it goes
  by the stay and the payment. An erased host whose connected account stops taking transfers
  afterwards has nobody to finish onboarding again: the payout run holds the share back and
  switches the flag off, and the share waits — no admin is told, nothing is set aside —
  until Stripe's news switches it on again.
  The structured log keeps the id and the request id (`Account <id> erased`), never the name
  or the address. Not built: exporting a person's data, and a grace period to undo it.
- The password and email rules live in `registerSchema` / `loginSchema` in
  `@repo/contracts`, like every other contract rule. `login` deliberately does not reuse
  the password rules of `register`: an old password that no longer passes the policy still
  has to get its owner in.

## Authorization

Two checks, and the split between them is the point.

- **The role check is a guard.** `RolesGuard` is registered through `APP_GUARD` right after
  `JwtAuthGuard` — guards run in registration order, and this one reads the user that one
  put on the request. It answers "may this kind of user call this endpoint at all" from the
  access token alone: no query, no row, nothing the handler would have to repeat.
- **`@Roles()` is opt-in**, unlike `@Public()`. A route with no decorator is open to every
  signed-in role, because "is there a session" has one right default and "which roles" does
  not — a guessed one would either lock out or let through. At least one role has to be
  named; `@Roles()` would read like a restriction and be none.
- **Two roles, `USER` and `ADMIN`; hosting is not one of them.** Whoever owns a listing
  hosts it and whoever booked a stay is its guest, so one `USER` is a guest of some stays
  and the host of others, and every rule about "the host" reads `listing.owner_id`, never
  `user.role`. Any user may publish a listing; an account cannot book its own
  (`OwnListingError` off the row `BookingRepository.create` already locks → `403`, the
  answer `POST /conversations` gives about one's own listing). A gate on hosting, should
  one be needed (verification, payouts), is a flag such as `hostOnboardedAt`, not a role.
- **Membership of a set, not a hierarchy.** ADMIN does not pass an `@Roles(Role.USER)`
  check by being senior to a user. A route admins may use names `ADMIN` itself, so what a
  role can reach is readable where the route is written — and `@Roles(Role.USER)` on
  "create a booking" keeps meaning what it says instead of quietly admitting the role
  above it.
- **The ownership check is not a guard**, and `src/auth/ownership.ts` says why: a role is a
  claim of the token and is known before the handler runs, while ownership is a property of
  a row and cannot be known until the row is read. A guard that decided it would fetch the
  row the handler is about to fetch anyway. So it lives in the service, next to the read.
  A `403` from the guard means "not your kind of endpoint", a `403` from the service means
  "not your row". `ownsOrIsAdmin` is where the one real hierarchy lives — an admin passes
  without owning anything, and that is a rule about rows rather than about endpoints.
- **A scope is neither of the two.** What `GET /bookings` returns depends on the caller, and
  that goes into the `where` of the query (`pageFor` in `BookingService`), not into a
  filter the client may pass: a query that cannot return a forbidden row needs no check
  after it. An admin's scope is every stay; a user's is one of two halves of their own,
  and `side` (`GUEST`, the default, or `HOST`) picks which — it chooses between two scopes
  of the caller's and never reaches past them, which is why the client may pass it. The
  lookups take the same `side` (`LookupService.listings`), and `/lookups/guests` answers a
  user with no listings an empty page rather than a `403`. The switch over the role is
  exhaustive on purpose — a third role stops compiling there instead of falling through to
  a scope somebody has to guess at — and it picks one of three named queries on
  `BookingRepository` rather than assembling a `where`, so an unhandled role reaches no
  query at all instead of an unscoped one. Its `default` assigns the role to `never` and
  throws, because the type is not the whole guarantee: the role arrives in a signed access
  token that `JwtStrategy` does not parse against the contract, so one minted before a role
  was retired still carries the old name for as long as `JWT_ACCESS_TTL` — the `OWNER`
  removed by `20261021120000_drop_owner_role` lands there and is refused until the next
  refresh.
- **Reading and writing are separate rules over the same row.** Who may read a stay is
  `getReadable` (the guest, the host, an admin); who cancels it, and on what terms, is
  `BookingCancellationService.mayCancel`, which returns the caller's `ActorKind`: the
  guest refunds by the policy, the host must give a reason (`400`), refunds the guest in full
  and owes a fee for a paid stay, an admin refunds in full. The reason is asked for before
  the cancellation's lease, and only of a row that could be cancelled at all: a stay cancelled
  already is a `404` to its host as to anybody, and since a row never becomes cancellable
  again, the lease is taken by no request that will be refused for its body. Which of the
  three the caller is comes from `cancellerOf` in `@repo/contracts` — the frontend words its
  dialog by the same rule — and the relation comes before the role: a guest or a host made
  admin outside the API since cancels their own stay as its guest or its host, by the
  policy or with a reason and a fee, and `ADMIN` is the role acting on somebody else's
  stay, the separation of duties every money path keeps. That is why `remove` does not
  reuse the check in `findOne`.
- **403 or 404 depends on whether the caller could have found the row anyway.** A listing
  refused to another owner answers `403`: the catalogue is readable by every signed-in
  user, so "exists, but not yours" tells them what `GET /listings` told them a moment
  earlier. A booking is the other case — nothing lets a stranger list bookings, so a `403`
  would be the one way to learn that an id exists at all, and `getReadable` answers
  `404` for a row the caller may not read. Cancelling has no `403` left to give: everybody
  who may read a stay — the guest, the host, an admin — may cancel it, each on their own
  terms, so `mayCancel` takes the canceller from the rule that answers the `404`
  (`readerOf`, which `getReadable` reads through as well): a caller who is none of the three
  is refused there, never named a canceller by elimination.
- **Roles come from the database, never from a request.** `/auth/register` always writes a
  `USER`, and no route changes a role: an admin account is made outside the API (the seed,
  or a write to `users.role`). `PATCH /users/:id` only blocks and reopens, and only a
  `USER`'s account. **The role in a token is the row's as it was at issue, not as it is**:
  that write to `users.role` — a demotion as much as a promotion — and a `blocked_at`
  written on an admin the same way reach the session only at its next refresh, so a token
  can go on claiming `ADMIN` for up to `JWT_ACCESS_TTL` after the row stopped saying so.
  `RolesGuard` is the token's answer and is enough for a read. **A route that moves money
  or cannot be undone does not stop at it**: it reads the caller's row in its own
  transaction and refuses one that is no longer an active admin (`role = ADMIN`,
  `blocked_at` and `deleted_at` empty — an erased admin is gone, a `401` where the route
  has one) with a `403` — `HostFeeRepository.waive` is the model
  (`WaivingAccountNotAdminError`), and `UserRepository.update` does the same
  (`CallerNotAdminError`), because the sessions a block deletes do not come back with a
  reopen. A new admin route of that kind does the same. The e2e
  helper `signInAs` writes the role into the row and logs in again, because the token
  minted at registration says `USER`. The migration that retired `OWNER` turns every such row into a
  `USER` before it casts the column — Postgres cannot drop an enum value, so it is a new
  type and an `ALTER COLUMN ... USING`, which would refuse a row still holding the old one.

## Payments

Stripe, through PaymentIntents and Elements. The three payment modules are split into `domain/`,
`application/`, `infrastructure/` and `presentation/` because the money has several entry points into one set of
rules (HTTP, the webhooks, the BullMQ jobs) and two external worlds (Postgres, Stripe):
`payment` is the provider's side, `booking` the stays, `payout` the host's share.

- **The dependencies run one way, and registries are how the other way is reached.**
  `payment` imports no stay; `booking` imports `payment`; `payout` imports both and nothing
  imports `payout`. What a webhook event means is decided by whoever registers a
  `PaymentEventHandler` with `PaymentEventDispatcher` in `onModuleInit`:
  `BookingPaymentHandler` (a payment, a refund, a lost dispute) and `PayoutEventHandler`
  (disputes, and the news about hosts' accounts). Each writes only its own columns, so the
  order they run in does not matter. What the booking side has to tell the payout side — a
  stay confirmed, a refund recorded — it tells `StayEvents`, an awaited registry rather
  than an event bus: a listener that throws fails the caller, and the event is retried.
- **The port is the external service, not the database.** `PaymentGateway` and
  `PayoutGateway` are abstract classes, which Nest takes as their own injection tokens; the
  Stripe adapters are provided behind them. The unit specs fake the ports, and
  `e2e/specs/payment.e2e-spec.ts` overrides the payment one with the real adapter minus its
  outgoing calls, so the signature check is the production code. A gateway speaks `Cents`,
  as Stripe does, so the adapter converts nothing.
- **`STRIPE_STAND_IN_URL` sends every Stripe call to a stand-in** — the browser suite's
  hermetic stack runs this way, against the stand-in it starts itself
  (`apps/web/e2e/stripe/server.ts`). The adapters stay, and so do the key and the webhook
  secrets, required as against Stripe: the client is only given the stand-in's address as
  its host (`createStripeClient`), which the SDK puts in place of every base address it
  knows, so a call added to either adapter later goes there too. The stand-in signs its
  deliveries with the secret the API checks, so the inbox and the handlers run as they do
  in deployment. `loadPaymentConfig` refuses the variable with `NODE_ENV=production`, and
  anything but an `http(s)` origin on `localhost` or `127.0.0.1` — off this machine because
  the key goes with every call, and with no path because the SDK would drop it unsaid.
- **The webhooks are an inbox** (`POST /payments/webhook`, `POST /payouts/webhook`). A
  delivery is verified (the signature over the raw body — `src/common/body-parsers.ts` keeps
  the bytes for these two routes only), written to `payment_events` and answered `200` at
  once; the `payment-event` queue's worker handles it afterwards and stamps
  `processed_at`. Stripe expects a `2xx` within seconds, and the work behind an event calls
  Stripe and waits for leases. The worker runs four events at a time, so one waiting on a
  lease or on Stripe does not hold the rest behind it. A failed run is retried with a growing pause, and a
  repeatable sweep re-queues an event a lost job left unprocessed, a hundred at a time
  (`payment_events_unprocessed_idx`, partial). **Every failed run is counted on the row**
  (`attempts`, `last_error`), and after `MAX_EVENT_ATTEMPTS` (24 — three rounds of the
  job's own eight, about half an hour) the event is set aside (`failed_at`): neither the
  worker nor the sweep touches it again, and every admin is told (`PAYMENT_EVENT_FAILED`).
  An event that fails the same way every time would otherwise be retried for good with
  nobody told. **A run that finds the stay held by another — a cancellation's or a
  settlement's lease — is no failure**: the handler throws `PaymentEventBusyError`, which
  the dispatcher retries without counting, since a lease runs out on its own. Clearing
  `failed_at` and `attempts` hands it back to the sweep. A daily job
  deletes the events processed more than `EVENT_RETENTION_DAYS` (90) ago — Stripe
  redelivers for three days, so nothing older has anything left to deduplicate. An unsigned delivery is a `400`; one that
  could not be recorded a `500`, which Stripe delivers again. Both routes are `@Public()`,
  `@SkipThrottle()` and out of `/docs`. The payout webhook's thin events become a
  `PaymentEvent` of kind `account` and go through the same inbox.
- **The handlers are idempotent on their own**, which is what makes retrying safe:
  `confirmPayment` is a conditional `updateManyAndReturn` on `PENDING_PAYMENT` (whatever the
  deadline — a lapsed hold no path has released still holds its nights), every write to
  Stripe goes under an idempotency key, and a refund is looked up by its key before it is
  sent, so it goes out once even after Stripe forgot the key. Stripe does not order its
  deliveries, so a refund or a dispute of a payment whose hold is still pending, unpaid and
  unrefunded (`awaitsItsPayment`) arrived before the payment's own news: it throws
  `PaymentNotConfirmedYetError` and comes again, counted, rather than being read as news
  about a payment that never confirmed a stay — the hold is confirmed or released within
  minutes, well inside `MAX_EVENT_ATTEMPTS`.
- **The amount is the server's.** The hold is priced inside the locking transaction
  (`quoteStay` over `readPricedListing`), stored as `bookings.amount_cents` with its nights in `booking_nights`, and charged as it is.
  A stay costs between `MIN_CHARGE` and `MAX_CHARGE` after its discount (Stripe's floor
  and ceiling for one charge — `@repo/contracts`, re-exported by `payment/domain/money.ts`);
  `create` refuses a quote outside them by `chargeRefusal` itself — one `UnchargeableStayError`
  carrying its words (`STAY_TOO_CHEAP`, `STAY_TOO_EXPENSIVE`), answered as a `422` — the rule
  the booking form applies before the press, so the two cannot bound a stay differently.
- **One PaymentIntent per hold, opened by the payment form.** `POST /bookings/:id/payment`
  opens it under `booking-<id>-payment` and answers its `client_secret`; a second call
  replays the same intent, and `attachPayment` writes its id only into an empty column and
  only while the hold is pending — a hold released while Stripe answered gets the intent
  withdrawn and the caller a `409`. Only the guest is answered (`403` to the host and an
  admin), and only while the hold is pending and inside its deadline (`409`). Two calls at
  the same moment are one too many for Stripe, which refuses the second under the key while
  the first is in flight (`idempotency_key_in_use`): the adapter throws
  `PaymentOpeningInProgressError` and the caller gets a `409` to retry, not the `502` of an
  unreachable provider. A `POST`
  because it opens something at Stripe; the frontend calls it from the browser, never from a
  render. The intent carries `metadata.bookingId` and `metadata.site` (`STRIPE_SITE`): a test
  account is shared by every developer's `stripe listen`, so a payment another site opened
  reads as naming no booking and is left alone.
- **A payment that confirms nothing is refunded** in full under `payment-<pi>-unheld`, and
  the guest is told (`PAYMENT_REFUNDED`) by the run whose `recordRefund` wrote the empty
  column — capped at `amount_cents`, which the column's `CHECK` holds it to. A booking this
  payment confirmed (`paid_at`, never cleared) is a redelivery and refunds nothing even if
  it was cancelled since. `confirmPayment` confirms only with the intent the row names (or
  none yet), and another intent naming the same booking goes back without touching the
  row's refund total. A payment naming a booking this database does not hold is left alone
  and logged, like one naming none: erasing an account keeps its bookings, so no erasure
  took the row, and it belongs to another database.
- **Only payment methods that confirm at once are offered, and the code says which.** A
  method that stays `processing` for days outlives its fifteen-minute hold and is refunded
  in full when it lands, so the intent is opened with `allowed_payment_method_types` set to
  `INSTANT_PAYMENT_METHODS` (`stripe-payment.gateway.ts`, the two capture lists together) —
  not `payment_method_types`, which the pinned API version refuses with a `400`. The
  dashboard still decides which of them are switched on: Stripe drops a listed method that
  is not enabled instead of failing the payment. A method added to the list has to be one Stripe confirms immediately. The
  frontend depends on that too: the stay's page reads `processing` as paid and takes the
  payment form away until the webhook (`bankAnswerOf`, `PAID` in
  `apps/web/src/_pages/bookings/booking`), so a method that settles over days — and can
  still fail after `processing` — is a change on that page first.
- **A hold is paid by an authorization where the method allows one, and taken when it is
  confirmed.** The intent is opened with `capture_method: "manual"` per method in
  `payment_method_options` for `MANUAL_CAPTURE_METHODS` (cards, Link, PayPal, Klarna, Amazon
  Pay, Revolut Pay, MobilePay, Cash App Pay, Afterpay) and with Stripe's automatic capture
  for `IMMEDIATE_CAPTURE_METHODS` (iDEAL, Wero, Bancontact, EPS, MB WAY, Zip — the pinned
  API offers no manual capture for them; Wero's own page lists it, but neither the API
  reference of `STRIPE_API_VERSION` nor the SDK has options to ask for it). Both lists are
  checked against the SDK's types — the first is an object literal of the options
  themselves (`MANUAL_CAPTURE`), the second is held to `ManuallyCapturable`, the methods
  whose options take `capture_method` — so a method on the wrong one stops compiling
  rather than reaching Stripe as a `400`. The guest's confirmation then sends
  `payment_intent.amount_capturable_updated` (`kind: "authorized"`), and
  `BookingPaymentHandler` reads the stay under `whileCancelling`: a hold still pending —
  whatever its deadline, as `confirmPayment` reads it — for this intent or none yet, at the
  quoted amount, is captured (`PaymentGateway.capture`, under `payment-<pi>-capture`; a
  capture refused for the intent's state is read back, so a run that died after it finds
  what it took, and a redelivery after the confirmation finishes the announcement a run left
  undone) and confirmed through the same `confirmOrRefund` a `succeeded` goes through;
  anything else — a lapsed, released or cancelled hold, another intent, another sum — is
  withdrawn (`cancel`), which charges nobody, rather than taken and refunded with Stripe's
  fee kept (Afterpay takes the first instalment at authorization and gives it back then).
  The capture's own `succeeded` comes after and finds the stay confirmed. A capture can also
  leave the intent `processing`, which Stripe documents for some methods: the run ends
  there, counting no failure, and that `succeeded` confirms the stay — or refunds a payment
  a release beat, as for a method taken at once. A release by the deadline takes no lease,
  so it can still slip between the read and the capture: then the capture is refused as
  `canceled` (`withdrawn`, nothing taken), or the release's withdrawal finds a taken payment
  and the stay refunds it as before — a window as long as one call to Stripe instead of the
  whole time a payment can land late. A card authorization lapses after seven days, far
  beyond a fifteen-minute hold. The webhook endpoint has to deliver the event (the
  Dashboard's list in `README.md`, `--events` of the `stripe` service in
  `docker-compose.yml`).
- **A cancellation is final when it is answered, and its refund follows it.**
  `DELETE /bookings/:id` calls no payment provider. A hold can be cancelled at any time, a
  confirmed stay only before the moment of check-in (`checkInInstant`: `from` at the stay's
  `check_in_time` in its `time_zone`, both copied off the listing under `create`'s lock like
  the policy, backfilled `UTC` / `00:00` for the stays from before them) — by the guest, the
  host and an admin alike (`isCancellableOn`, `409` once it has begun; never for a stay ended
  early). `refundQuote` decides the refund — a guest's
  by the stay's own `cancellation_policy` (copied from the listing under `create`'s
  `FOR UPDATE` lock, like the amount, so a later change of the listing's policy restates no
  stay; a request that names the version of the listing its guest was shown —
  `listingUpdatedAt`, which the booking form always sends and every save of the listing,
  prices included, stamps — is refused with a `412` under the same lock when the listing's is
  no longer it, rather than taking a price or freezing a policy the guest never read, and not
  a `409`, which the form reads as its calendar being stale): the share of the window the cancellation falls in, measured from `checkInInstant`,
  or in full within the grace period, less what was refunded already; a host's and an
  admin's whatever is left, always, under any policy. `cancel` writes who cancelled, when and
  why (`cancelled_by`, `cancelled_at`, `cancellation_reason`) in the statement that writes
  `CANCELLED` — the provider's news cancels with none of them — and `BOOKING_CANCELLED`
  carries the canceller and the reason to the other side. The booking page states the same quote. `cancel` writes the amount as
  `refund_owed_cents` in the statement that writes `CANCELLED`, and `BOOKING_CANCELLED`
  carries it as `refundCents` (`null` for a hold). The booking freezes the policy's name, not
  its terms, so a row of `CANCELLATION_TERMS` is never edited once a booking can carry it:
  new terms are a new policy (`FIRM_V2` — the contract's enum, its row, a migration of the
  Prisma enum), and the old one stays for the stays already taken under it. The `refund-cancellation` job sends it under
  `booking-<id>-cancellation` (one cancellation per booking, so no amount in the key), capped
  again by what Stripe says is left, and `settleOwedRefund` raises `refunded_amount_cents` by what
  the refund named by that key gave back and clears the debt in one transaction. A refund
  Stripe refuses is retried by the job, and a sweep of its own on the same queue — apart
  from the hold sweep, so a slow Stripe holds back refunds alone — pays every debt still on
  a row whose cancellation lease is not running, fifty at a time and the fewest failures
  first (`bookings_refund_owed_idx`). That lease is compared on the database's clock, in raw
  SQL, because it was written with it. The worker runs four jobs at a time, so a refund
  waiting on Stripe does not hold a release behind it. A dispute opened after the
  cancellation leaves the debt waiting, out of the sweep — won, it is paid; lost, dropped. A
  disputed payment cannot be refunded: an open dispute is a `409`.
- **A stay can end early, and the unused nights are refunded by its policy**
  (`POST /bookings/:id/end-early`, `BookingEarlyEndService`). The guest or an admin; the
  host may read the stay but not end it (`403`). `mayEndEarly` (`@repo/contracts`): a
  confirmed stay whose moment of check-in has come — the very moment a cancellation is refused
  from, so there is never a time when both or neither is offered — with at least one night
  left after tonight, "tonight" being the listing's night (`stayDay`, the day in the stay's
  `time_zone`). The body names the check-out the caller was shown the refund for
  (`endStayEarlySchema`), and one that is no longer `earlyCheckOut` of the listing's today is
  a `409`: a confirmation pressed past the listing's midnight would otherwise end the stay a
  day later and refund a night less than the dialog said. It names the refund it was shown
  too (`refundCents`), and a refund now less than that is a `409` naming the new figure: a
  refund recorded since the page read the stay — an admin's, the dashboard's, counted by the
  Stripe read below — takes its part of the unused nights; more than stated is no reason to
  refuse. A day that turned onto the stay's last night says so rather than repeating the
  rule, and so does a stay ended early already — a second press, another tab. Tonight is used: `to_date` moves to tomorrow
  (`earlyCheckOut`) and `ended_early_at` is stamped, in one conditional `UPDATE` that matches
  the stay as it was read (still `CONFIRMED`, the same `to_date`, never ended, owing nothing),
  so the `EXCLUDE` constraint and the waitlist (`announceFreed`) see the nights after it free
  and `isReviewable` opens the review at once. The stay stays `CONFIRMED`, and
  `booking_nights` keep what was bought — the refund is measured by them
  (`unusedNightsRefund`: the nights from tomorrow's on at their own prices, times the
  policy's `unusedNightsBps`, rounded half up once; an earlier partial refund names no
  nights, and neither does a rate's discount, so both are read as spread over every night
  alike by price, and the unused ones keep `notRefunded / Σ nights` of their worth — the
  night used is not given away, nor the earlier refund taken back out of the nights left,
  and a discounted night gives back what it cost at the discount). What was refunded is the larger of the row's
  total and Stripe's, read under the lease (`findRefunds`, the request's four seconds), so a
  refund whose `charge.refunded` has not arrived yet — the dashboard's, an admin's a moment
  ago — counts; a Stripe that cannot be reached is a `502` with nothing written, and a refund
  already found under the key the debt would go out under is a `409`. A
  stay with no nights recorded (before `store_money_in_cents`) is a `409`. The refund is
  written as `refund_owed_cents` in the same statement — nothing for a stay nobody paid, a
  share of nothing, a lost dispute or one refunded in full; an open dispute is a `409`
  whatever the share, as it is for a cancellation, and the stay's page offers no button — and
  sent by the cancellation's `refund-cancellation` job under
  `booking-<id>-cancellation`. The key is shared safely: a cancellation happens only before
  check-in and an early end only after it, so no booking has both — and
  `BookingCancellationService` refuses a stay with `ended_early_at` (`409`) whatever its
  dates, as `isCancellableOn` does — the backstop should the two rules ever be measured from
  different moments again. Under `whileCancelling`,
  like a cancellation. `STAY_ENDED_EARLY` goes to both sides but whoever ended it — a guest's
  early end to the host, an admin's to both — with the new `checkOut`, who ended it and
  `refundCents` (`null` with no money to speak of, as `BOOKING_CANCELLED`'s), through
  `notifyBothSidesOfEarlyEnd` in `stay-notices.ts`. The host's side needs nothing of its
  own: `owedToHost` counts the debt as refunded, and `settle` reverses what was paid out
  beyond it.
- **An admin gives back part of a stay without cancelling it** (`POST /bookings/:id/refunds`,
  `@Roles(ADMIN)`, `adminRefundSchema`; `BookingAdjustmentService`). The caller is read again
  first (`adminStanding`), before the lease and the stay: an account gone since its token is a
  `401`, one demoted or blocked a `403`. The refund goes out while the admin waits —
  `refundNow`, in the request's four seconds — named `booking-<id>-adjustment-<requestId>`
  (`metadata.key`): the dialog mints `requestId` when it opens, so a second press is the same
  refund. The idempotency key is that name and the amount (`…-<cents>`), because Stripe keeps
  a refusal for its key for a day: a lower amount after Stripe refused the first is a request
  of its own instead of the refusal again. Under `whileCancelling`, so the debt and the refund
  total hold still — waited for a second (`LEASE_WAIT_MS`) rather than a cancellation's
  three, so the wait and the two calls to Stripe fit the frontend's ten; a press past it
  reaches the dialog as an unknown answer, which the claim below makes safe to press again. **A press is claimed
  before Stripe is asked**: a `booking_adjustments` row with `refund_id` empty and the amount
  asked for, completed with Stripe's answer. A press already completed answers its row
  (`200`); one only claimed — the answer was lost — goes on with its claimed amount, and
  another amount is a `409`, so one `requestId` can never become two refunds whatever the
  client does. Before anything is sent the payment's refunds are read once (`findRefunds`):
  the press's own refund found there is recorded as Stripe has it, whatever a dispute or a
  webhook did since; otherwise the stay is measured against the larger of its recorded
  refund total and Stripe's, so a refund whose `charge.refunded` has not arrived yet — an
  admin's a moment ago, the dashboard's — counts. An open dispute is a `409`, and so is more
  than `refundableCents` on the day — what was paid less what was refunded and what a
  cancellation still owes, and for a stay that can still be cancelled (`isCancellableOn`) all
  of it but the last cent, since `charge.refunded` cancels a stay not yet begun once it is
  refunded in full; refunding all of it is `DELETE`'s. An unclaimed press the record alone
  refuses is refused before that read, and a stay nobody paid for with no call at all.
  **Stripe's refusal deletes the claim**, since nothing went out: more than the charge has
  left (`RefundExceedsPaymentError`) or any other `invalid_request_error`
  (`RefundRefusedError` — a dispute whose webhook has not arrived, a charge too old), both a
  `409`; a Stripe that could not be reached, timed out or answered `5xx` (`502`) leaves it for
  the press again. **The record's refusal deletes a claim only a minute after Stripe was last
  asked for it** (`CLAIM_SETTLE_MS`, from `attempted_at`): the press's own request may still be
  carried out by Stripe after the call gave up, and a refund landing after the release would
  be one no row names — a claim asked for more recently is a `409` to press again shortly.
  Every press that sends a claim to Stripe once more stamps `attempted_at` first
  (`markAttempt`), so the minute runs from the latest request, not from the claim's
  `created_at`. Stripe's own refusal needs no wait: it answered
  under the press's idempotency key, which a request still in flight would have been refused
  under instead. `GET /bookings/:id/refunds` lists every row, a claim included with
  `refundId: null`, so a press whose dialog was closed can still be finished under its own
  `requestId` from the stay's page; and each refund beside what its bank did with it
  (`bounce`, read from `refund_failures` by the refund's id). Nothing else is new downstream:
  `charge.refunded` raises `refunded_amount_cents` and tells the guest (`PAYMENT_REFUNDED`),
  `StayEvents` reaches `settle`, and a payout already sent is reversed by the difference.
  The list is newest first.
  What Stripe answers to the keys is `stripe-payment.gateway.spec.ts`'s, over the SDK with its
  `fetch` replaced (`Stripe.createFetchHttpClient`), so its own error classes are parsed.
- **A debt or a payout that keeps failing is set aside**, the way the inbox sets an event
  aside: every failed run counts on the row (`refund_attempts`/`refund_last_error`,
  `payout_attempts`/`payout_last_error`) — a run that only found the stay's lease taken
  (`CancellationInProgressError`, `SettlementInProgressError`) is no failure and counts nothing — the sweeps read the fewest failures first so a
  failing row cannot fill a batch, and after `MAX_REFUND_ATTEMPTS` (30, about half an hour of
  the minute sweep) or `MAX_PAYOUT_ATTEMPTS` (24, about a day of the hourly one) the row is
  stamped `refund_failed_at`/`payout_failed_at`, the sweep leaves it alone, the job stops
  retrying and every admin is told (`CANCELLATION_REFUND_FAILED`, `PAYOUT_FAILED`). Clearing
  the stamp and the counter hands it back — see the routes below.
- **What was set aside is an admin's to act on over HTTP**, not in SQL — three lists behind
  `@Roles(Role.ADMIN)`, each a keyset page newest first over a partial index that holds
  only the set-aside rows (`admin_set_aside_lists`), so reading them costs nothing however
  large `payment_events` and `bookings` grow. The cursor is one shape for the three
  (`common/set-aside-cursor.ts`), its tag naming the list and, where a list has two halves,
  the half (`refund-failures-OPEN`, `bookings-stuck-payout`). Each list also takes the
  filters its query schema names — every one `from`/`to`, days in UTC with either end
  alone (`setAsideWithin`); the events `eventId` (whole) and `type` (a part, any case);
  the bounced refunds `refundId`, `paymentId`; the refunds and the stuck stays `bookingId`,
  `listingId`, `guestId` and `hostId`, the last three read through the stay, so an orphaned
  refund matches none of them. None has an index of its own: they narrow the walk along
  the list's own index. For the events and the stuck stays that index is partial and holds
  only the set-aside rows; `refund_failures` is one row per bounced refund, and its
  resolved half is a record that keeps growing, so a filter there skips rows along
  `refund_failures_failed_at_refund_id_idx` (`refundId` aside — it is the key). That is
  cheap while the table is small; an index per filter is the step if it ever is not. A cursor is not tied to them: the frontend drops it
  whenever a filter changes, and one carried over only starts a narrower list at its place.
  - `GET /payment-events/failed` and `POST /payment-events/:id/retry`: the retry clears
    `failed_at` and `attempts` and queues the event at once rather than leaving it to the
    sweep. The usual order is a fix deployed first, then the retry; every handler is
    idempotent, so it is safe. A queue that refuses the job after the hand-back is logged
    by the queue's adapter rather than answered as an error, the same for the two retries
    below — every job port swallows its own failure: the row is handed back already, the
    sweep picks it up, and a second click would only meet a `409`.
  - `GET /refund-failures?status=OPEN|RESOLVED`, each row with the stay it belongs to
    (`null` once no booking names the payment), and `POST /refund-failures/:id/resolve`
    with a `resolution`. No "send it again": the same card refuses the same refund, so the
    money goes back outside Stripe and the API records how. `resolution` and `resolved_at`
    are written together or not at all (`refund_failures_resolution_with_resolved_at`), and
    only into an open row, so a second resolution is a `409` and the first one stands.
  - `GET /bookings/stuck?kind=refund|payout`, the stay whole beside `owedCents`, the
    attempts and the last error; declared before `GET /bookings/:id`, which would take
    `stuck` for an id.
    The retry is split by who may send the money: `POST /bookings/:id/stuck/refund/retry`
    is `BookingController`'s, `POST /bookings/:id/stuck/payout/retry` is
    `StuckPayoutController`'s in the payout module, because `booking` cannot import
    `payout`. Each clears its `*_failed_at` and `*_attempts` only while the money is still
    owed (a debt still on the row, a transfer still unsent) and queues the job at once.
    A retry of a row that is not set aside is a `409`, of one that is not there a `404`
    (`writeOrRefuse`, which takes a code and a sentence for each: `PAYMENT_EVENT_NOT_SET_ASIDE`
    / `_NOT_FOUND`, `REFUND_FAILURE_ALREADY_RESOLVED` / `_NOT_FOUND`, `REFUND_NOT_SET_ASIDE`
    and `PAYOUT_NOT_STUCK` with `BOOKING_NOT_FOUND`, `HOST_FEE_NOT_OWED` / `_NOT_FOUND`).
    The two webhooks answer `WEBHOOK_SIGNATURE_MISSING` (no signature header, or no raw body
    to check one against) and `WEBHOOK_EVENT_INVALID`; no browser reads them, the provider's
    dashboard and the logs do. A payout's retry hands back exactly what its list shows —
    `stuckPayout` in `booking-where.ts` is the one condition both read, so a stay a
    lost dispute or a full refund left owing nothing is a `409` rather than a retry that
    would only find that out again, and so is one an open dispute holds until it is won,
    or one a refund still owed holds until the refund is recorded — that refund is sent
    first. Its cut is `payoutOwed`, the same one `findDuePayouts` reads, so the list never
    shows a stay the sweep would pass over.
- **The per-booking leases** (`infrastructure/booking-lease.ts`): `cancelling_until` for a
  cancellation, its refund job and the payment webhooks (`whileCancelling`, sixty seconds,
  three of waiting), and `settling_until` for the settlement of the host's payout
  (`whileSettling`). A lease rather than a lock an open transaction holds, because the work
  under it calls Stripe and a pinned connection per caller starves the pool. The deadline
  is the database's clock, so instances with clocks apart agree on it. The holder renews
  the lease every third of its length while the work runs, so slow work keeps the row;
  only a holder that died or froze loses it, and a renewal that finds the lease taken
  logs the loss when the work ends instead of taking it back. One that waits too
  long is a `409` to a cancellation and a retry to a job or an event.
- **The API version is pinned** (`STRIPE_API_VERSION` in `stripe.ts`, the version
  the installed SDK is typed against — the compiler refuses another). The webhook
  endpoints in the Dashboard have to deliver in that version; `readEvent` warns once per
  process about an event in another. Locally `stripe listen` runs with `--latest`, which
  is the same version while the installed SDK is current.
- **Stripe is called with four seconds a call and no retry of the SDK's own**
  (`stripe.ts`). What retries instead is whatever ran the call — a person pressing
  the button again, a job's next attempt — safe because every write goes under a key. The
  calls a job or a webhook handler makes (refunds, withdrawals, transfers, reversals and the
  reads under them) pass `BACKGROUND_REQUEST` as their request options instead: eight seconds
  and two SDK retries, since nobody waits on them. A new gateway method takes one or the
  other by who calls it; one called from both sides — `transfersEnabled`, asked by the
  payouts screen's refresh and by the payout job and the account events — is told which by
  its caller (`Caller` in `ports/payout-gateway.ts`). **The payout countries are never read
  at runtime.** The country specs are a list of over half a megabyte that a sandbox once
  took twenty seconds to answer after hours without a read (2026-11-19, and 21 s again on
  the first sync); Stripe sends it uncompressed whatever `Accept-Encoding` asks for and
  leaves no field of a spec out, so its size is not ours to shrink. So the list is a
  snapshot in the repository (`payout-countries.snapshot.ts`: the platform's country and
  each offered country's currency), written by `scripts/sync-payout-countries.ts`
  (`stripe:sync-countries`, `COUNTRIES_REQUEST` — thirty seconds, two retries — since only a
  script waits on it) and proposed once a week as a pull request by
  `.github/workflows/payout-countries.yml`. Merging that pull request is the decision to
  offer a country; one Stripe transfers to that the platform does not want goes into
  `EXCLUDED_PAYOUT_COUNTRIES` (`payout-countries.reading.ts`) and is never proposed again.
  The file is generated in Prettier's spelling and is not edited by hand. Nothing in a
  request, a spec or the browser suite reaches Stripe for the countries.
- **A refund the bank sent back** (`refund.failed`) is kept in `refund_failures` — keyed by
  the refund's id, its stay a relation with `onDelete: SetNull`, because the record of money
  still owed to a guest must not go with whatever deletes a booking row — today only the
  cleanups (`e2e/support/database.ts`, the seed), since erasing an account keeps its bookings and is
  refused while such a row is unresolved — and told to
  every admin (`REFUND_FAILED`)
  by the delivery that wrote the row. The stay goes on recording it as refunded: the money
  is the guest's, and a person sends it back some other way and records how
  (`POST /refund-failures/:id/resolve`, below).
- **The moment of check-in is the listing's, copied onto the stay.** `listings.time_zone`
  (an IANA name, `timeZoneSchema` — the contract checks it against `Intl`, since Postgres
  knows no list a `CHECK` could read) and `listings.check_in_time` (`HH:mm`, held there and
  on `bookings` by `*_check_in_time_format`) default to `UTC` and `15:00` for a listing
  created without them; `bookings.time_zone` and `check_in_time` have no defaults, so
  `create` has to copy them, under the `FOR UPDATE` lock that copies the policy, with the
  moment they make (`check_in_at`, the payout sweep's cut). A zone is stored as the API's
  `Intl` resolves it, a zone IANA has renamed under its name of today (`Asia/Kolkata`, not
  CLDR's `Asia/Calcutta`), and an offset is refused whatever it is spelled as — `+05:00`,
  `Etc/GMT+5`, or `EST`, which `Intl` would resolve to `America/Panama` and keep a New York
  host an hour off all summer (`canonicalTimeZone`). A response carries the zone unchecked
  (`storedTimeZoneSchema`): the reader's `Intl` is not the API's. Every conversion goes
  through `runtimeTimeZone`, which falls back to the older name IANA keeps as a link
  (`Europe/Kiev` for `Europe/Kyiv`) where a runtime's zone data predates a rename, so a
  name stored under IANA's spelling of today still reads in an older browser; a zone newer
  than a runtime's data altogether is refused there in words (`RangeError`). Every rule
  measured from the moment of arrival reads them through `checkInInstant`. Which check-in
  day is gone is the listing's too: `create` refuses a day before its today
  (`isCheckInDayPast`, the zone read under the lock, `CheckInDayPastError` → `400` in the
  schema's words), since the schema knows no listing and refuses only a day gone everywhere
  (`earliestToday`). It checks the version of the listing first, so a form read before the
  host moved the listing east is answered `412` rather than told its day has passed. The
  waitlist's `join` refuses the same day and writes when it ends there
  (`check_in_day_ends_at`, `checkInDayEnd`), which every read of the list drops an entry by:
  a query cannot convert a day into the listing's zone, and Postgres's zone data is not the
  `Intl` every rule converts with. `isReviewable` stays on UTC days, being about no place.
- **The money columns carry `CHECK`s** (`bookings_amount_positive`,
  `bookings_amount_within_charge`, `bookings_*_within_amount`): an amount above zero and
  not above `MAX_CHARGE`, and nothing refunded, owed or paid out beyond it — for the writes
  that go around the API, as the price columns have.
- **Notices**: `BOOKING_CONFIRMED` to both sides, `PAYMENT_REFUNDED` to the guest of a late
  payment or a dashboard refund — through `notify`, which never throws. What only a person
  can put right goes to every admin through `notifyAdmins` (`REFUND_FAILED`,
  `PAYMENT_EVENT_FAILED`, `CANCELLATION_REFUND_FAILED`, `PAYOUT_FAILED`, `PAYOUT_SHORTFALL`). A redelivery of a
  payment that confirmed a still-confirmed stay repeats the payout's scheduling and the
  notices unless `confirmation_announced_at` says they were done; the whole event runs under
  `whileCancelling`, so two runs over one payment tell both sides once.

- **Money is whole cents end to end** (`Cents` from `@repo/contracts`, re-exported by `payment/domain/money.ts`): the columns,
  the contract, the ports and the provider's events, `StayMoney` and the stays the handlers
  read, `owedToHost`, the idempotency keys. A number read off a row (`toStayMoney` and
  `nullableCentsOf` in `booking/infrastructure/stay-rows.ts`), a payload or a provider's
  object passes `cents` once, which refuses a fraction and a negative amount alike — so a
  `subtractCents` of more than there is throws instead of handing a debt on, and a caller
  that may meet one caps it with `minCents` first. A branded amount goes into a column, a
  response body or a notice as it is; a notice that carries an amount carries the stay's
  `currency` beside it (defaulted to `CURRENCY` on read for the notices written before it).
  The API imports all of it, `CURRENCY` and `currencySchema` included, from `payment/domain/money.ts` rather than from the contract.
  A payment and a transfer are made in the stay's own `currency` (`StayMoney.currency`, read
  off the row), never in the constant: `PaymentGateway.open` and `Payout` carry it. `+`/`-` on two amounts gives a plain `number` back, which is why the
  arithmetic goes through `addCents`/`subtractCents`/`minCents`/`maxCents`. A log line or an
  exception message reads an amount through `formatCents` (`361.05`). The contract's rules
  count cents too (`hostShare`, `stayTotal`, `refundQuote`), and the schemas
  brand what they parse, so a response read on either side is `Cents` already. The inbox stores
  its payload in cents; `store_money_in_cents` moved the events and notices written before it.

### Host payouts

Stripe Connect as a marketplace, with **separate charges and transfers**: the guest pays the
platform, and the host is paid their share by a transfer once the stay has begun.
`PayoutService` owns it; the account the transfer goes to is `HostAccountService`'s.

- **The rule is the contract's.** `hostShare` (what is left after refunds, less
  `PLATFORM_FEE_BPS`, rounded half up once; the platform keeps the rest of the money, so no
  cent is lost or invented between the two) and `payoutDueAt` (`PAYOUT_DELAY_HOURS` after
  `checkInInstant`) live in `packages/contracts/src/payout.ts`, because the host's
  screen states them — and so does `owedToHost` (nothing for an unpaid stay or a lost
  dispute, a refund owed counted as refunded, `hostShare` of the rest), because
  `GET /bookings/stuck` states what the job would send as `owedCents` (the refund owed for
  `kind=refund`; for `kind=payout` a reservation still standing that the stay covers, else
  `owedToHost` less the fees left for it — what the host owes (`owedFeesWhere`) shared out
  over all their stuck payouts, the first set aside first (`shareOutHostFees`), so one debt
  comes off one host's rows once rather than off each, with what a reservation the stay
  outgrew kept back counted back in, since its release hands it back first; `owedOnStuck` in
  `booking/domain/stuck-stay.ts`, applied by `BookingRefundService`) — the admin's screen draws
  the figure and does not apply the rule. `domain/payout.ts` applies it to the row's facts
  and adds what only the API decides: nothing leaves while a dispute is open (`mayPayOut`).
- **A host is an Accounts v2 recipient**, opened by `POST /payouts/account` in the country
  the host picked (`openPayoutAccountSchema`) and written only into the empty
  `users.stripe_account_id`; a second call answers the account already there, its country
  unchanged. Stripe requires `identity.country` before `defaults.currency` and
  `configuration.recipient`, fixes it at opening and onboards by it, so the country comes
  first and `POST /payouts/account/session` is a `409` (`PAYOUT_ACCOUNT_NOT_OPENED`) until
  then. **Which countries is Stripe's answer, taken as a snapshot**: `transferCountries`
  answers the countries of `payout-countries.snapshot.ts`, which the sync reads off the
  platform's own account and its country spec's `supported_transfer_countries` — where
  Stripe lets this platform send a transfer; a country with no spec, a malformed code or one
  in `EXCLUDED_PAYOUT_COUNTRIES` is dropped. The snapshot is the platform's country's: the
  key production runs on has to belong to an account in `PAYOUT_PLATFORM_COUNTRY`: a
  deployment (`NODE_ENV=production`) reads its own account once at boot and refuses to start
  in another country (`PlatformCountryCheck`, `retrieveCurrent` — one small read, not the
  specs; a Stripe it cannot reach then is only a warning), and the probe refuses a sandbox
  in another one. The spec is a filter in its own right, not only the source of a
  currency: the transfer countries of a platform in Poland include IS, MC and SM, which
  have none, and a sandbox refused `stripe_transfers` in IS with an error carrying no
  `code` (2026-11-19) — while Stripe infers `defaults.currency` from the country when none
  is sent (the spec's own for DE, GB, CH and US). **An account holds its own country's currency**: `defaults.currency` is
  the spec's `default_currency` (the snapshot's `PAYOUT_COUNTRY_CURRENCIES`), so a host gives the
  local bank account they have rather than one in `CURRENCY`, which is what the industry
  does — the transfer still goes out in the stay's currency, funded by its charge
  (`source_transaction` wants the two to match), and Stripe converts it on its way into the
  account. A country the snapshot does not hold is refused before Stripe is asked
  (`not_in_snapshot`). The list is a reading of the specs, not Stripe's own check of an account, so the two can
  disagree: a refusal in `COUNTRY_REFUSALS` (`account_country_unsupported_currency` kept as
  the fallback) becomes `PayoutCountryRefusedError`, a `400` `PAYOUT_COUNTRY_UNSUPPORTED`
  rather than a `502`, and the country leaves the process's list until a restart;
  `scripts/probe-payout-countries.ts` (`stripe:probe-countries`) compares the snapshot with
  what a sandbox opens, country by country, through the adapter itself — given every
  spec's currency through `PAYOUT_COUNTRIES`, the optional table the adapter otherwise takes
  from the snapshot, so a country the snapshot leaves out is asked about too, all but one
  with no spec or in `EXCLUDED_PAYOUT_COUNTRIES`, which it leaves out by design — and reports
  a snapshot the specs no longer match. For a platform in Poland the probe found two countries the list offered
  and Stripe refused — `capability_not_available_without_other_capability`: in the US and
  Canada `stripe_transfers` cannot be requested without `merchant` `card_payments`.
  `MERCHANT_COUNTRIES` adds that configuration there (the account can then take cards, which
  the platform never asks of a host, and onboarding asks for a business profile and a bank
  account too). The country specs say nothing of it, so a country missing from the list is
  learnt from the refusal itself: `openAccountAsStripeAllows` asks once more with
  `merchant` (another body, so another key), keeps the country for the process and warns in
  the log to add it to `MERCHANT_COUNTRIES` — the host never sees the refusal, and the list
  only spares those countries the refused request. The probe reads what was learnt
  (`learntMerchantCountries`) and reports such a country as `NEEDS MERCHANT`, failing the
  run, rather than counting the second try as the list being right. Refused again with `merchant` asked for,
  the code counts as the country refused (`COUNTRY_REFUSALS`). `closeAccount` reads which
  configurations the account carries from Stripe and names all of them, since a learnt
  `merchant` is not the country's to tell. A sandbox refuses a transfer to an account whose `stripe_transfers`
  is not active, and an Express account's onboarding cannot be finished over the API, so
  whether a transfer reaches a cross-border host is `stripe:probe-transfer`'s, run by hand
  after onboarding in the app — or on a sandbox account opened with `dashboard: "none"`,
  which takes test data and the terms of service over the API (see `README.md`). Run that
  way (2026-11-18, platform in Poland), a USD transfer reached DE, GB and CH on one
  `recipient` configuration, converted on the way in. `GET
/payouts/account/countries` hands the list to the form, and `open` refuses any other country
  with a `400` (`PAYOUT_COUNTRY_UNSUPPORTED`, the schema's code and words for a malformed
  one — `PAYOUT_COUNTRY_UNSUPPORTED_MESSAGE` of the contract), because an account opened
  elsewhere would onboard and never be paid. The idempotency key is
  `user-<id>-account-<sha256 of the body>`: Stripe refuses a key it has seen with other
  parameters and a v2 key lives thirty days, so a key of the user alone would refuse for a
  month a host whose first account was opened but never attached and who then picks another
  country or renames themselves (a v2 request that failed is not stored — a retry runs it
  again). The price is a second account when both requests reached Stripe: `open` reads the
  column back after its write, and an account it opened that the column does not hold — a
  racing request with another body wrote first — is closed by a `close-account` job on the
  `host-payout` queue (`HostAccountService.closeAccount` → `closeAccount`, naming every
  configuration Stripe says it carries, an account closed already left alone), not inside
  the request: two more calls to Stripe behind an opening would outlast the frontend's
  twenty seconds and show an error to a host whose account is attached. The job retries six
  times; one that gives up, or a close that could not be queued, is logged with the id for
  a person to close in the Dashboard. One opened and never attached at all (the API gave up waiting on a
  request Stripe went on to carry out) stays at Stripe, unnamed by any row. Two requests
  with the same body at once are one too many for the key: v2 answers with an
  `idempotency_error` (`StripeIdempotencyError`; a v1-shaped `idempotency_key_in_use` is
  taken too), the adapter throws `PayoutAccountOpeningInProgressError` and the caller gets a
  `409` (`PAYOUT_ACCOUNT_BEING_OPENED`), which the form retries, as for a payment. Opening
  an account takes Stripe over four seconds, so that call waits eight, and the frontend
  waits twenty for this route (`timeoutMs` of `apiRequest`). Onboarding is Stripe's embedded
  component on the frontend.
- **`users.payouts_enabled_at` selects a payout and Stripe's answer releases it**: `payOut`
  asks `transfersEnabled` again right before the transfer, and a lapsed account is held back
  and the flag switched off. The flag is written from the account events and from
  `POST /payouts/account/refresh`, which the payouts screen calls while onboarding is
  unfinished; `GET /payouts/account` only reads the row. The write that switches it on
  queues a `pay-host` job rather than paying inside the request or the event.
- **Bookings are never refused for a host who cannot be paid.** Their payouts wait.
- **A host who cancels a paid stay owes a fee** (`hostCancellationFee` in the contract: 10%
  of what the cancellation refunds — the payment less what went back already — more than 30
  days before `checkInInstant`, 25% more than 48 hours before, 50% after that; at the very
  moment a window closes the next tier applies, as with a refund; nothing for a hold, for
  a stay nobody paid for such as the seed's, for one refunded in full already, or for one
  whose dispute was lost — that money went back through the bank, so nothing is refunded).
  `BookingCancellationRepository.cancel` writes the `host_fees` row — one per
  stay, `booking_id` unique — in the cancellation's own transaction, `HOST_CANCELLATION_FEE`
  tells the host, and from the third fee within a year every admin hears
  (`HOST_CANCELLATIONS_THRESHOLD`, a notice of the same name) — a fee an admin waived is
  not counted, the waiver saying the cancellation was not the host's doing. The host's
  overview (`cancellationsInWindow`) counts the same stays: both read
  `countedCancellationsWhere` and `cancellationsWindowStart` in `booking-where.ts`. Nothing of a cancelled stay was ever paid to the
  host, so **the fee is withheld from their next payouts** rather than debited: Stripe's
  account debits want the host's signed consent, the same region and money on a balance a
  recipient account has usually paid out already. `payOut` takes two
  steps. `PayoutRepository.reservePayout` is a short transaction under a per-host
  `pg_advisory_xact_lock`, so two stays of one host paid out at once cannot keep back the
  same debt: it fixes `payout_reserved_cents` (`owedToHost` less what the host owes in the
  stay's currency — a payout keeps back cents of what it sends, and the stuck list shares
  the fees out by host and currency alike, `hostFeesKey`) and
  `fee_withheld_cents`, and adds the latter to the fees' `withheld_cents` oldest first,
  recording which fee each part went to in `host_fee_withholdings` (the fee's
  `withheld_cents` is the sum of its rows). The transfer then goes out under
  `whilePayingOut` — the settlement's lease, never a transaction, so no connection waits on
  Stripe — after reading the stay once more: a reservation a refund or a dispute has
  outgrown since is not sent but handed to `settle`, which releases it, and the next run
  reserves afresh. The record writes `transfer_id`,
  `paid_out_amount_cents` and `paid_out_at` and clears the reservation. A retry finds the
  reservation and sends the same amount under the same key — a transfer found by its group
  for less than was reserved is recorded as found and every admin is told
  (`PAYOUT_SHORTFALL`, beside the error in the log), because nothing sends the difference
  and a person has to; a reservation made afresh after
  a release counts up `payout_reservations`, whose number is part of the key, so another
  amount is a new request rather than one Stripe refuses — or answers with a saved failure —
  for 24 hours. `settle` resolves a reservation left unrecorded that has a reason to go back
  (the stay no longer covers it, or the payout cannot go out — below): under the lease no
  transfer is on its way, so a transfer Stripe holds (`findTransfer`, by `transfer_group`)
  is recorded and settled — and the host told (`PAYOUT_SENT`, after the lease, as the payout
  run tells of its own), the shortfall check above applied the same way; with none, the
  reservation is released, its withheld handed back
  to the fees, and the next payout run reserves afresh. A payout being set aside whose
  hand-back finds the transfer is recorded rather than reported: the record clears
  `payout_failed_at` (a payout recorded is not stuck; the attempts stay as its history), and
  no `PAYOUT_FAILED` goes out. One the stay still covers is left to
  its payout run without asking Stripe — the run records a transfer sent under its key just
  the same. Switching a host's account off queues the host's run, and the sweep still
  selects a stay of theirs with a reservation standing, so that run hands it back. An open
  dispute hands it back from the event, which comes again while the lease is taken. A reservation
  is a hold, released when the payout behind it cannot go out rather than left for a wait
  nobody can bound: a payout set aside after `MAX_PAYOUT_ATTEMPTS`, one whose host's
  account cannot receive transfers, and one an open dispute holds, hand it back the same way, whatever the stay still
  covers — fees kept back from money nobody sent would read as paid while it waits — and
  the next run, or the admin's retry, reserves afresh. CHECKs keep
  the reservation off a paid-out stay and money kept back to reserved or paid-out stays.
  A payout the fees take whole sends no transfer, which is why "paid out" is `paid_out_at`,
  not `transfer_id` (`payoutOwed`, `bookings_awaiting_payout_idx`). `settle` counts
  `paid_out + fee_withheld` as what the host holds: a later refund comes out of the transfer
  first, and whatever the transfer cannot cover goes back as debt onto the fees this stay's
  payout kept it back for — by its `host_fee_withholdings`, a fee still owed first and the
  newest of them first, a waived one last, where it is forgiven with the fee — instead of a
  negative transfer. Nothing lands on a fee the stay never paid towards, so a waiver
  forgives what the screen showed it forgiving. A fee nobody can withhold — a host who never earns
  again — stays owed on the admin's screen; the platform does not charge a host's card.
  `POST /host-fees/:id/waive` (ADMIN, a reason) forgives what is still owed and records the
  admin who did (`waived_by_id`, restricting the user); what was withheld stays withheld. The
  role in the token is not trusted: the admin's row is read `FOR KEY SHARE` in the waiver's
  transaction, before the fee, so an account gone since the token is a `401` rather than a
  foreign key violation, and one demoted or blocked since by a write outside the API a
  `403`. Only
  `GET /host-fees?hostId=` names the admin (`waivedBy`); the host's `/mine` answers `null`.
  It takes the host's lock like every write that changes what the
  host owes, so it never lands between a reservation's read of the fees owed and its
  keeping back from them. Every transaction that holds the host's lock and a `bookings` row
  takes the lock first (`lockHostFees`): the reservation, a release and a settlement's write
  alike, the last two off the host the lease read, so the two locks never meet in opposite
  orders. The `CHECK`s (`host_fees_withheld_within_amount`,
  `host_fees_waived_with_reason`, …) hold the ledger for the writes around the API.
- **Two halves, like hold expiry**: a delayed job per stay at `payoutDueAt` (`payout-<id>`,
  scheduled off the `checkIn` a confirmed stay announces to `StayEvents`)
  and an hourly sweep, a hundred stays a run, the fewest failures first, over
  `bookings_awaiting_payout_idx` (partial: paid, not paid out, not set aside), which leaves
  out a stay refunded in full or owed a refund. The sweep cuts by `bookings.check_in_at` —
  `checkInInstant`, written by `create` beside the zone and the time it is made of
  (`checkInData` in `stay-rows.ts`, which the seed writes through too) and never again — so it
  reads only stays already due: a cut by `from_date` would have to leave room for every zone
  and let in stays not due for two more days, which would fill the batch ahead of a payout
  waiting on a retry.
- **A transfer is idempotent and recorded once**: funded by the stay's own charge
  (`source_transaction`), sent under `booking-<id>-payout-<reservation>` — a retry of one
  reservation is the same request, and two reservations never race, since a new one is made
  only after `settle` found no transfer for the last under the lease — and looked up by
  `transfer_group` and `metadata.bookingId` before it is sent, because Stripe forgets a key
  after 24 hours. The payout is recorded only into a reserved stay not paid out. Those three
  and the lease are what keep the stay's job, the sweep and a host's `pay-host` job — run
  four at a time by the worker — to one transfer. A
  refund or dispute that lands while the transfer is in flight does not undo the write;
  `settle` takes back the difference straight after.
- **`settle` is the one place that takes money back from a host**: under `whileSettling` it
  compares `paid_out_amount_cents` with what is owed now and, when the row says more is held,
  asks Stripe what the transfer still holds — a reversal whose write was lost is already
  off it — reverses the difference under `booking-<id>-reversal-<held cents>-<owed
cents>` and lowers `paid_out_amount_cents` from exactly what it read. Two settlements of one stay queue on the lease instead of reversing the same money
  twice; `e2e/specs/payout.repository.e2e-spec.ts` runs the lease against the real database.
  **The exchange rate of a cross-border host is the host's.** A reversal is stated in the
  transfer's currency (USD), so the platform gets back exactly what `settle` asks for and
  `paid_out_amount_cents` stays exact; the host's account is debited in its own currency at
  the rate of the reversal, so a moved rate and the rounding of partial reversals land on
  their balance (the sandbox left a CHF host one centime negative). Not verified: a real
  rate drift, a host who has already paid out (`losses_collector` is `application`, so the
  platform likely stands behind a negative balance), and a reversal refused for an
  insufficient balance.
- **A refund** (`charge.refunded`) is the booking side's: it raises `refunded_amount_cents` to
  Stripe's total, tells the guest of a refund no job of this API recorded — the dashboard's
  or an admin's partial one — cancels a stay not yet
  begun refunded in full — one under way or over keeps its status and its nights, as a lost
  dispute's does — and announces the refund to `StayEvents`, where `PayoutEventHandler`
  settles.
- **Disputes** move forward only — `OPEN` from none, `WON`/`LOST` from none or `OPEN` —
  because Stripe does not order its deliveries. Opened, the host is told (`PAYMENT_DISPUTED`)
  and nothing is sent — a reservation standing then is handed back, since no payout run
  reads a disputed stay; won, the stay's `pay-out` job is queued; lost, `settle` reverses what
  was sent and the booking side cancels the stay if its check-in has not come.
  `PAYOUT_SENT` tells the host about each transfer.
- **Stripe's side has to be set up once**: Connect enabled with the platform profile and
  loss liability accepted, and — deployed — a second event destination for the thin
  account events with its own secret (`STRIPE_PAYOUT_WEBHOOK_SECRET`, which falls back to
  `STRIPE_PAYMENT_WEBHOOK_SECRET` outside production only, because `stripe listen` signs both
  kinds with one; with `NODE_ENV=production` a missing one stops the boot).

## main.ts

`src/main.ts` is already set up and driven by environment variables:

- `assertConnectionUrlsMatchCompose()` before anything else, and before `NestFactory.create` on purpose: creating the module connects Prisma, so a `DATABASE_URL` that stopped agreeing with `POSTGRES_*` would be reported as a refused connection rather than as the two lines of `.env` that drifted apart. `src/common/env-consistency.ts` holds the rule — see "Environment" below;
- `logger: nestLogger()` in `NestFactory.create`: every `Logger` of `@nestjs/common` writes through pino (`nestjs-pino`, configured by `loggerParams` in `src/common/logging.ts`) — JSON lines in production, `pino-pretty` (a dev dependency, picked by `NODE_ENV` alone) elsewhere, silent under Jest. Handed over at creation rather than through `bufferLogs` and `app.useLogger(app.get(Logger))`, the documented way: that one buffers the boot, and a module that fails to start is then written by Nest's own console logger, in colour, the one failure a deploy's log has to show in its format. `nestLogger` builds `nestjs-pino`'s two classes by hand from the module's own options, and in production drops what `InstanceLoader`, `RoutesResolver` and `RouterExplorer` say at every boot, a line per module and per route. What fails outside Nest's guard — the `.env` check, a port taken — is caught by `bootstrap().catch`, logged as `fatal` through `theLogger` and ends the process. One pino instance (`theLogger`) serves both halves; a line names its level (`"level":"error"`, not pino's `50`, which a platform's log viewer does not read) and states its time in ISO 8601 (`LOG_FORMAT`). pino-http logs a line per request, mounted by `useRequestLog` as the first middleware of `main.ts`, and `LoggerModule` is told `useExisting` so it does not mount a second one: the module would mount it when Nest initialises, behind the body parsers, and a malformed body's `400` or an oversized one's `413` would go unlogged and unnamed. Not an interceptor either, which runs after the guards and never sees the `401`s and `429`s they answer. The module still puts the request's logger in async storage, so a line logged inside a request carries its `req`. An e2e spec that reads the request id calls `useRequestLog` itself, the way `useSecurityHeaders` is applied. The request is logged by an allowlist (`id`, `method`, the path, `ip`, the status, `userId` once the guard set one), never pino's default dump of every header, which would carry the session cookies and the Stripe signature. The path goes without its query string (`loggedPathOf`): that is where a filter's search goes, an admin's lookup of an account by its address among them. A request the client left before its answer was finished is logged as `499` with `aborted: true` (`loggedStatusOf`, nginx's "client closed request"), not as the `200` the handler had set — every closed tab ends the event stream that way, at `info`. The id is an `X-Request-Id` the caller sent if it looks like one, a UUID otherwise, and it goes back on the answer — the frontend's BFF mints one for every browser request and drops whatever the browser sent, so it is the BFF's id the API adopts (`REQUEST_ID_HEADER` of `@repo/contracts` is the name both sides spell); inside a request every other log line carries it too. A `4xx` is `info`: a refresh after an expired token is a routine `401`. `GET /health` is left out of the request log; a probe that fails is still logged, as an error Terminus writes with the request's id. A new log line is written through `new Logger(Context)` as before — never `console` — and never puts a token, a cookie or a body into the message. `logging.spec.ts` runs the options against a real request and reads the lines written, the parsers' refusals included;
- `GET /health` (`src/health/`, `@nestjs/terminus`): readiness, not liveness — `200` while Postgres (`SELECT 1`, a second at most — `DatabaseHealthIndicator`, not Terminus's `PrismaHealthIndicator`, which reaches `SELECT 1` only by matching the text of the error a MongoDB ping gets from Prisma) and Redis (`RealtimeService.ping`, on the publisher, which fails at once while disconnected) both answer, `503` naming which did not, and never the error, which names internal hosts on a public route. It is what `.railway/railway.ts` hangs the deploy's `healthcheck` on. Right after boot the Redis connection may still be opening and the probe says so, which is why `e2e/specs/health.e2e-spec.ts` polls;
- listens on `API_PORT ?? PORT ?? 3001` at `API_HOST ?? '0.0.0.0'`;
- CORS: the list of origins from `WEB_ORIGIN` (comma-separated), `credentials: true`;
- `trust proxy` from `TRUST_PROXY`. Express counts `X-Forwarded-For` from the right, so the value is the number of proxies that **append** to it, not the number of hops a request makes — the frontend's BFF forwards the header untouched and is therefore not one of them, while the proxy in front of this service is (it appends the frontend server's address). 0 means believe nothing and use the socket address. It is what makes `req.ip` — and with it the rate limiter's bucket — the client rather than the proxy. Never set above the truth: one entry too many and `req.ip` becomes a header the client writes rather than an address.
- `bodyParser: false` plus `useBodyParsers` (`src/common/body-parsers.ts`): Nest's two parsers keep the raw body for `/payments/webhook`, `/payouts/webhook` and `/webhooks/mail`. Stripe and Resend sign the exact request bytes.
- `useSecurityHeaders` (`src/common/security-headers.ts`): Helmet with its defaults, one directive aside — `upgrade-insecure-requests` is dropped, because the one HTML page it acts on is `/docs`, which exists only outside production and is served there over plain HTTP (Safari upgrades even `localhost`, and Swagger UI's scripts would fail to load). The default `script-src 'self'` is enough for Swagger UI, which loads its scripts as files of this origin. It is registered before `SwaggerModule.setup`, which mounts its routes on Express at once — middleware added after it never reaches `/docs`. Helmet comes as a package rather than through `app.useSecurityHeaders()`, which is Nest 12's. `e2e/specs/security-headers.e2e-spec.ts` applies the same function. The frontend's BFF copies these headers onto its answers, all but `Strict-Transport-Security` (see "The BFF" in `apps/web/CLAUDE.md`). What they protect is modest and known: a browser reaches this API only through the BFF — the Next server's own direct calls (renders, the login and register actions) and Stripe's webhooks read no such header — so they matter for `/docs`, for anybody opening the API's public address by hand, and for any future client that calls it directly. The headers that protect the site's visitors are the frontend's own, and its HSTS is Vercel's.
- Swagger at `/docs`: the document is built by `createOpenApiDocument` (`src/common/openapi.ts`), which `main.ts` serves and `e2e/specs/openapi.e2e-spec.ts` checks — one function, so the spec cannot test a builder the page does not use. It is built from the same zod schemas, and `cleanupOpenApiDoc` is mandatory (in `nestjs-zod` 5 it replaced `patchNestJsSwagger`). It is published only when `NODE_ENV !== "production"` — the document describes the whole API surface. `addCookieAuth(ACCESS_TOKEN_COOKIE)` declares the session and `addSecurityRequirements` applies it to every operation, matching the global guard; `@Public()` is what drops it again. `/auth/refresh` and `/auth/logout` name the refresh cookie with `@ApiCookieAuth(REFRESH_TOKEN_COOKIE)` beside `@Public()`'s empty requirement. The credential is a cookie, so "Try it out" works from a browser that logged in through `/auth/login` and not from a value pasted into "Authorize" — a browser never lets a page set the `Cookie` header; the login body's example is a seeded demo account for that reason.
  - Every route carries `@ApiOperation({ summary })` — one line for a reader of `/docs`, prefixed `Admin:` when only an admin reaches it — and its controller one `@ApiTags`, a name from `TAGS` in `openapi.ts`, which is also the order the page lists them. The spec fails a route without either.
  - The answers no handler throws are not decorated: `addSharedResponses` walks the finished document and adds the global pipe's `400` to every route that takes a query or a body — the one answer that carries `errors` — and `ParseUUIDPipe`'s `400`, a `message` alone, to every route with a path id it checks, the guard's `401` to every route the document asks a session of, and the limiter's `429` (with `Retry-After`) to all. A route that declares the same status for a reason of its own keeps it first, joined with `\n\n` the way Nest joins two decorators. A pipe is invisible to `@nestjs/swagger`, so which path ids are checked is read off Nest's route-argument metadata (`uuidPathParameters`, matched to an operation by the `operationIdFactory` the builder states) and those are drawn `format: uuid`; a provider's id — `POST /payment-events/:id/retry`'s `evt_…`, `POST /refund-failures/:id/resolve`'s `re_…` — is a bare string with no `400` of its own. Not `DocumentBuilder.addGlobalResponse`: that would put the guard's `401` on the open routes too, and it keeps its responses in a process-wide store that a second document built in the same process inherits.
  - A request body's example is `withExample(schema, example)` in the module's `dto/*.dto.ts` (`src/common/api-example.ts`): typed as the schema's input, so a field the contract drops is a compile error, and parsed by `api-example.spec.ts`, which loads every DTO file, so a length or a refinement is checked too; `e2e/specs/openapi.e2e-spec.ts` fails a request body without one. Days come from `exampleDay(n)`, counted when the DTO module loads, because a check-in may not be in the past; ids are `EXAMPLE_ID`, naming no row. Examples go on the API's DTOs and not on the contract: the contract is the web's too, and a form has no use for them. A parameter's description is the contract's `.describe()`, which both sides can read — only the paging pair carries one so far.

Do not hardcode the port, the host or an origin. A new frontend origin goes into `.env`, not into the code.

## Environment

The connection URLs repeat what docker-compose.yml is given, and nothing links the two — Compose cannot assemble a URL from parts, so `POSTGRES_USER/PASSWORD/DB/PORT` and `REDIS_PORT` describe the containers while `DATABASE_URL` and `REDIS_URL` describe how the application reaches them. `assertConnectionUrlsMatchCompose()` compares the pair at boot instead of leaving the drift to surface as a refused connection fifteen minutes later.

- **It checks the local setup, not the deployment.** A platform hands over a ready URL — a pooler host, `sslmode=require` — and sets no `POSTGRES_*` at all, so an absent part is not an error but the signal that there is nothing to compare against. Every branch of the check is written to be silent in that case, which is also why a URL the WHATWG parser refuses is only reported where the parts are there: a multi-host connection string is legitimate and none of this function's business.
- **The host is deliberately not compared** — Compose is never told one, so there is no second side to disagree with.
- **An omitted port reads as the well-known one** (5432, 6379), because that is exactly what Compose publishes when `POSTGRES_PORT` is unset: the two agree rather than differ.
- **A URL with no host is named once, not unpacked.** `localhost:5432` parses rather than throws — `localhost` becomes the scheme — and comparing its empty fields would turn one typo into a list of invented mismatches. A unix socket has no host either, and is recognised by the `host` query parameter libpq spells it with and left alone.
- What it does not answer is whether the URL reaches anything: a stopped container, or a volume still holding the credentials it was first initialised with, is what the connection itself reports. Changing `POSTGRES_*` still needs `docker compose down -v`.
- A new variable that appears on both sides of that split belongs in the same check, next to the ones already there.

## Tests

- Unit: `*.spec.ts` next to the code, `rootDir: src`, run with `pnpm test` from the root. No database needed: a service is given fakes of its repositories and a repository spec mocks `PrismaService` (`{ provide: PrismaService, useValue: ... }`), so what a unit test checks is the logic around the queries rather than the queries. The script is a bare `jest` on purpose — see the note on `--experimental-vm-modules` below.
- E2E: `e2e/specs/*.e2e-spec.ts`, with shared helpers in `e2e/support/`, config `e2e/jest-e2e.json`, run with `pnpm test:e2e` from the root. They hit the real database **and Redis** from docker-compose (it needs `docker compose up -d` and applied migrations) and reset both in `beforeEach` — `resetDatabase` wipes the tables, `resetQueue` (`e2e/support/queue.ts`) obliterates the `booking-expiry` queue. The script loads the root `.env` and enables `--experimental-vm-modules` — do not remove it. `maxWorkers: 1` in the same config is not optional either: the spec files share one database, and in parallel workers one file's cleanup wipes rows another one is working with. `booking.concurrency.e2e-spec.ts` is phase 4's proof — ten parallel identical `POST /bookings`, exactly one `201`. `booking-expiry.e2e-spec.ts` is the other half of that phase and the one thing no request can provoke: a hold is released fifteen minutes later by a job, so the spec drives the queue directly, pushes a deadline into the past and waits for the worker `app.init()` started.
- `--experimental-vm-modules` is needed by the tests that actually execute queries, not by every test that sees Prisma. Prisma 7 has no binary engine: with a driver adapter the generated client loads a WASM query compiler through `await import(...)` on `$connect()`, and Jest forbids a dynamic import inside its vm context without the flag. No unit test ever gets the real `PrismaService` — a service sees fakes of its repositories, a repository spec a mock — so its constructor never runs and `$connect()` never happens; hence no flag there. If a unit spec starts failing with `A dynamic import callback was invoked without --experimental-vm-modules`, it has reached the real database: mock Prisma, do not add the flag.
- Both test tasks are declared in `turbo.json` with `dependsOn: ["^build"]`, so run them from the root. The specs import `@repo/contracts` schemas as values and need the built `dist/`; a direct `pnpm --filter @repo/api test` skips the build and fails on a fresh clone.
- A new controller or service comes with a spec modelled on `src/booking/application/booking.service.spec.ts` (`Test.createTestingModule`).
- A cursor is untrusted input and gets a spec of its own — `catalogue-cursor.spec.ts`, `booking-cursor.spec.ts`, `user-cursor.spec.ts` and `lookup-cursor.spec.ts`, and both are about what the parse refuses: a key the column it names could not hold, an id that is not one, an ordering nobody offers, and a cursor the other list of this API issued. What a fake repository has to get right beside them is the shape the service reasons about (a page of `limit` rows with `hasMore`, a scope the filters narrow), not the SQL — that is the e2e specs' half.
- A service spec fakes the repositories instead of mocking Prisma — every module has them, so the only spec left holding a `PrismaService` mock is the one written for a repository itself (`src/auth/account-mail.repository.spec.ts`): `src/auth/auth.service.spec.ts`, `src/user/user.service.spec.ts`, `src/listing/listing.service.spec.ts` and `src/booking/application/booking.service.spec.ts` run their service against in-memory stores and assert what ends up stored, so the test states the rule ("a replayed token revokes the family", "an owner may read the stay and not cancel it") rather than the call the service happens to make. The fakes are typed `PublicOf<Repository>` (`src/common/testing/public-of.fakes.ts`, one declaration for every spec) — a mapped type keeps only the public surface, so a fake needs no inheritance and still stops compiling when the real class gains or drops a method, or changes what one returns. An argument added to an existing method it does not catch: a shorter signature stays assignable to a longer one, and method parameters are compared bivariantly even under `strictFunctionTypes`. With the repository faked, the Prisma code paths of that module are covered by e2e alone; that is the trade, and it is why `e2e/specs/auth.e2e-spec.ts` and `e2e/specs/listing.e2e-spec.ts` have to keep exercising them. Where a query decides something HTTP cannot provoke on demand, the e2e spec takes the repository out of the container and calls it directly instead of going through the API. There are two: `e2e/specs/refresh-token.repository.e2e-spec.ts`, because which of two parallel refreshes reads the row first is a matter of timing — reading it after the winner burned it is a replay, not the race the conditional update exists for; and `e2e/specs/booking.repository.e2e-spec.ts`, because the `EXCLUDE` constraint violation (`23P01`), read through `isExclusionViolation` when two overlapping creates race past the in-transaction check, is an adapter-specific error shape HTTP cannot provoke — the kind of parse that has to be executed against the real driver rather than trusted. The same spec refuses a guest that is gone or erased at the locked read of their row; neither foreign key reaches the insert any more (a missing listing is refused by the `FOR UPDATE` read, a missing guest by that one), so the translation of `23503` through `violatedConstraint` stays in `create` only as a backstop.
- In e2e, check the response with a schema from `@repo/contracts` (`bookingSchema.parse(response.body)`) — that way the test catches a drift from the contract, not only a status code.
- Every route except the `@Public()` ones is behind the global guard, so an e2e spec talks to the API through the agent from `e2e/support/session.ts` (`signIn(app)`) — a `request(app.getHttpServer())` without cookies only ever gets a 401. A rule that differs by role needs an agent per role: `signInAs(app, Role.ADMIN)` provisions a fixture account, writes the role into the row and logs in again because the first token still says `USER`. A host is not a role, so it is `signIn(app, hostCredentials)` — a second `USER` whose listing makes it the host.
- `e2e/support/event-stream.ts` reads `GET /events` off a real socket (`app.listen(0)`, once per application, and `fetch`) for the notification and conversation specs: supertest waits for a body to end, and this one never does.
- The cleanup is `resetDatabase(app)` from `e2e/support/database.ts` rather than a `deleteMany` in each spec. The order is the reason it lives in one place: bookings and conversations restrict the listings they point at, and deleting users first would cascade into listings the bookings still reference. Messages go with their conversation through `onDelete: Cascade`. Refresh tokens go with their user through `onDelete: Cascade`.

## Checks

The lint is type-aware (`recommendedTypeChecked`), so it catches what plain ESLint misses: unhandled promises, unsafe operations on `any`. Fix the rules rather than disabling them. A floating promise at the top level (like `void bootstrap()` in `main.ts`) is marked with an explicit `void`, not ignored.
