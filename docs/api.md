# The API

What the API accepts and answers. The project itself is introduced in the [README](../README.md).

## API contract

The shape of requests and responses is described once — as zod schemas in `@repo/contracts`. The same schema yields:

- request body validation in Nest — through `nestjs-zod` and the global `ZodValidationPipe`;
- types for both sides — `z.infer`;
- form validation in the browser — through **react-hook-form**, on the field as it is left, before the request is sent;
- OpenAPI schemas at `/docs` — the documentation cannot drift away from the code. It is open in production too: the source is public, so it gives nothing away. On the live demo read it through the site, at <https://staydesk.dev/api/docs>, where "Try it out" goes through the same proxy as the site's own requests and uses the session of the browser.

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

Change the data format — change the schema; `pnpm check-types` shows what fell out of sync on both sides. Details on why this package is built while `@repo/ui` is not — in [packages/contracts/README.md](../packages/contracts/README.md).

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
| `POST`   | `/listings/:id/photos`             | a photo's row and a five-minute address to upload it to; owner or ADMIN, `403` — the listing holds 12           |
| `PATCH`  | `/listings/:id/photos/order`       | the photos' ids in their new order; owner or ADMIN, `409` — not the photos the listing has                      |
| `POST`   | `/photos/:id/uploaded`             | the file is in the bucket, prepare it, `204`; owner or ADMIN                                                    |
| `DELETE` | `/photos/:id`                      | remove a photo, `204`; owner or ADMIN                                                                           |
| `GET`    | `/photos/:id/:file`                | a prepared photo, `480`, `672`, `960`, `1600` or `2880` wide, `.avif` or `.webp`; `404` until ready; public     |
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
