import { z } from "zod";
import { CURRENCY } from "./currency.js";

/**
 * Money on this contract is a whole number of the currency's minor unit — cents — and
 * every field that carries some says so in its name (`amountCents`, `priceCents`): a bare
 * `amount: 12050` reads as twelve thousand to anybody who forgets the convention, and a
 * name is the one thing a forgetful reader cannot skip. The unit is the one Stripe charges,
 * refunds and transfers in, and a sum of nights stays exact in it, which a sum of
 * fractional dollars does not (`120.35 * 3` is `361.04999999999995`).
 *
 * Turning cents into the currency itself — and the text a person types back into cents —
 * is the interface's job, at its edge, and nothing in between converts.
 */

export const currencySchema = z.enum([CURRENCY]);

export type Currency = z.infer<typeof currencySchema>;

/**
 * An amount in cents, branded: a number read off a response, a row or a provider's object
 * passes this schema (or `cents`) once and is known to be whole and not negative from there
 * on, and a plain number — a dollar amount typed into a box — cannot be handed where cents
 * are expected without going through one of the two. The arithmetic of `cents.ts` keeps the brand;
 * `+` and `-` on two amounts give a plain `number`.
 */
export const centsSchema = z.int().nonnegative().brand<"Cents">();

export type Cents = z.infer<typeof centsSchema>;
