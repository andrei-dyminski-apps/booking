import type { Cents } from "./money.js";

/**
 * The arithmetic of `Cents`, in a file that loads no schema: a page that quotes a stay counts
 * by it and does not download zod for that. The schemas of money are in `money.ts`.
 */

/**
 * The same two rules as `centsSchema`, as a function: a fraction is the noise the type exists
 * to keep out, and a negative amount is no amount of money anybody holds — so
 * `subtractCents` of more than there is throws rather than handing a debt on as an amount.
 */
export function cents(amount: number): Cents {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError(
      `${String(amount)} is not a whole, non-negative number of cents`,
    );
  }

  return amount as Cents;
}

export const NO_CENTS = cents(0);

export function addCents(left: Cents, right: Cents): Cents {
  return cents(left + right);
}

export function subtractCents(left: Cents, right: Cents): Cents {
  return cents(left - right);
}

export function minCents(first: Cents, ...rest: Cents[]): Cents {
  return cents(Math.min(first, ...rest));
}

export function maxCents(first: Cents, ...rest: Cents[]): Cents {
  return cents(Math.max(first, ...rest));
}

/** A rate in basis points — 1500 is 15% — so no fraction of a percent is a float. */
export const BASIS_POINTS = 10_000;

/**
 * `bps` of `amount`, rounded half up. Integer arithmetic throughout: half the divisor is
 * added before the floor, so an exact half rounds up rather than to whatever binary noise
 * the float `0.85 * amount` would leave.
 */
export function shareOf(amount: Cents, bps: number): Cents {
  return cents(Math.floor((amount * bps + BASIS_POINTS / 2) / BASIS_POINTS));
}

/**
 * Stripe's ceiling for one charge (eight digits of cents). A hold above it could never be
 * paid and would only keep its nights off the calendar until it lapsed. The contract's
 * `MAX_PRICE` is the same number, so a single night at the ceiling still fits. On the
 * contract rather than in the API alone, so the booking form can say before the press that
 * a stay is outside what one payment carries — see `chargeRefusal`.
 */
export const MAX_CHARGE = cents(99_999_999);

/**
 * Stripe's floor for one charge; the contract lets a night cost a cent. Checked against the
 * amount after the discount, which is what the payment charges.
 */
export const MIN_CHARGE = cents(50);
