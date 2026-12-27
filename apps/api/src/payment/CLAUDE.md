# Payments

Moved here from `apps/api/CLAUDE.md`; host payouts are in `../payout/CLAUDE.md`.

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
  Dashboard's list in `docs/deployment.md`, `--events` of the `stripe` service in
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
