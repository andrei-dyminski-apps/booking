# Host payouts

Part of "Payments" — `../payment/CLAUDE.md`.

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
  which takes test data and the terms of service over the API (see `docs/development.md`). Run that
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
