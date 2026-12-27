# Booking and payments

How nights are held, paid for, refunded and paid out. The project itself is introduced in the [README](../README.md).

## Concurrent booking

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

## Payments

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

## Leases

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

## The waitlist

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
