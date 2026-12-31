import { z } from "zod";
import { BookingRate } from "./enums.js";
import { centsSchema } from "./money.js";

/** The schemas of a stay's price. The rules it is worked out by are in `stay-price.ts`. */

/**
 * One night of a stay, named by the day it starts on, and what it costs in cents. A schema
 * as well as a rule's result: a booking answers the nights it was quoted with
 * (`bookingDetailSchema`).
 */
export const pricedNightSchema = z.object({
  date: z.iso.date(),
  priceCents: centsSchema,
});

export type PricedNight = z.infer<typeof pricedNightSchema>;

export const bookingRateSchema = z.enum(BookingRate);
