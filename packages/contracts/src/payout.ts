import { addHours } from "date-fns";
import { z } from "zod";
import { DisputeStatus, type Booking } from "./booking.js";
import { checkInInstant, type CheckIn } from "./check-in-moment.js";
import { addCents, BASIS_POINTS, NO_CENTS, shareOf } from "./cents.js";
import type { Cents } from "./money.js";
import { rule } from "./error-code.js";
import { notRefunded } from "./refund.js";

/**
 * Here for the reason `refundQuote` is: the API transfers by it and the host's screens
 * state it. The host is paid once the stay has begun, so until then a cancellation takes
 * nothing back from anybody.
 */

/**
 * What the platform keeps of a stay, in basis points — 1500 is 15% — so the rate is an
 * integer like the amounts it is applied to. Stripe's fees come out of it.
 */
export const PLATFORM_FEE_BPS = 1_500;

/** A guest who arrives to a place not as described has that day to say so. */
export const PAYOUT_DELAY_HOURS = 24;

/**
 * What the host is paid of what the guest kept paying: 85% of 36105 cents is 30689, rounded
 * half up, in the host's favour. The rounding happens once, here, and the platform keeps
 * whatever is left of the money, so no cent is lost or invented between the two.
 */
export function hostShare(amount: Cents, refunded: Cents): Cents {
  return shareOf(
    notRefunded(amount, refunded),
    BASIS_POINTS - PLATFORM_FEE_BPS,
  );
}

/**
 * What the host should end up holding of a stay: nothing for one never paid or whose
 * dispute was lost — the bank took the money back from the platform, and the host's share
 * with it — and otherwise `hostShare` of what the guest kept paying, a refund still owed
 * counted as gone already, since paying it out would only be taken back. The API transfers
 * and reverses by it, and the list of stuck stays states it as `owedCents`.
 */
export function owedToHost(
  stay: Pick<
    Booking,
    | "amountCents"
    | "refundedAmountCents"
    | "refundOwedCents"
    | "paid"
    | "dispute"
  >,
): Cents {
  if (!stay.paid || stay.dispute === DisputeStatus.LOST) return NO_CENTS;

  return hostShare(
    stay.amountCents,
    addCents(
      stay.refundedAmountCents ?? NO_CENTS,
      stay.refundOwedCents ?? NO_CENTS,
    ),
  );
}

/**
 * `PAYOUT_DELAY_HOURS` after the moment of check-in (`checkInInstant`) — the guest's day to
 * say the place is not as described starts when they arrive, wherever that is.
 */
export function payoutDueAt(stay: CheckIn): Date {
  return addHours(checkInInstant(stay), PAYOUT_DELAY_HOURS);
}

/**
 * Where a host stands with payouts. `NOT_STARTED` has no Stripe account yet, `ONBOARDING`
 * has one that cannot receive transfers yet — details still owed, or under review — and
 * `ENABLED` is paid as its stays fall due.
 */
export const hostAccountStatusSchema = z.enum([
  "NOT_STARTED",
  "ONBOARDING",
  "ENABLED",
]);

export const HostAccountStatus = hostAccountStatusSchema.enum;

/** `GET /payouts/account` — the caller's own payout account. */
export const hostAccountSchema = z.object({
  status: hostAccountStatusSchema,
});

/**
 * The refusal of a payout country, worded once: the schema's for one nobody picked or one
 * spelled wrong, and the API's for one Stripe's list leaves out.
 */
export const PAYOUT_COUNTRY_UNSUPPORTED_MESSAGE =
  "Choose a country payouts can be sent to";

const countryUnsupported = rule(
  "PAYOUT_COUNTRY_UNSUPPORTED",
  PAYOUT_COUNTRY_UNSUPPORTED_MESSAGE,
);

/**
 * A country as Stripe spells it, ISO 3166-1 alpha-2. Which of them a host may pick is not
 * the contract's to list: it is Stripe's answer for the platform's own country
 * (`GET /payouts/account/countries`), and the API refuses any other under the same code and
 * in the same words (`PAYOUT_COUNTRY_UNSUPPORTED_MESSAGE`).
 */
export const payoutCountrySchema = z
  .string({ error: countryUnsupported })
  .regex(/^[A-Z]{2}$/, { error: countryUnsupported });

/** `GET /payouts/account/countries` — where a host's payout account can be opened. */
export const payoutCountriesSchema = z.object({
  countries: z.array(payoutCountrySchema),
});

/**
 * `POST /payouts/account` — opens the caller's payout account. Stripe fixes the country
 * when the account is opened and asks for that country's details during onboarding, so it
 * is asked for first and never changed afterwards.
 */
export const openPayoutAccountSchema = z.object({
  country: payoutCountrySchema,
});

/** Short-lived, so asked for whenever the components need one rather than stored. */
export const accountSessionSchema = z.object({
  clientSecret: z.string().min(1),
});

export type HostAccountStatus = z.infer<typeof hostAccountStatusSchema>;
export type HostAccount = z.infer<typeof hostAccountSchema>;
export type AccountSession = z.infer<typeof accountSessionSchema>;
export type PayoutCountry = z.infer<typeof payoutCountrySchema>;
export type PayoutCountries = z.infer<typeof payoutCountriesSchema>;
export type OpenPayoutAccountInput = z.infer<typeof openPayoutAccountSchema>;
