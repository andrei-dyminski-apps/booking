/**
 * The one currency every amount on this site is stored, charged and answered in. A fact
 * about the money already in the database rather than a setting: changing it would restate
 * every price without converting any of them. ISO 4217, lower case, because that is how
 * Stripe spells it.
 *
 * A booking stores the currency it was charged in beside its amount, so the record says
 * what it is on its own; a listing's prices are in this one. A second currency would be a
 * column on the listing and a list here, and a minor unit that is not always a hundredth —
 * which is why the interface asks `Intl` for the number of decimals rather than dividing
 * by a hundred.
 *
 * `as const` keeps the literal when it is copied into an object, where a plain one widens to
 * `string` and stops being a `Currency`.
 *
 * In a file that imports nothing, because every price on a screen is formatted in it and a
 * page does not download zod for that. The schemas of money are in `money.ts`.
 */
export const CURRENCY = "usd" as const;
