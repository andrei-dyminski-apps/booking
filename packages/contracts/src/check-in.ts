import { z } from "zod";
import { rule } from "./error-code.js";
import { canonicalTimeZone, isTimeZone } from "./time-zone.js";

/**
 * The schemas of a listing's time zone and check-in time. What is measured from them is in
 * `check-in-moment.ts`, which loads no schema.
 */

const TIME_ZONE_REQUIRED = rule(
  "TIME_ZONE_REQUIRED",
  "A time zone is required",
);

/** A zone a listing is saved with: checked, and rewritten to the name it is stored under. */
export const timeZoneSchema = z
  .string({ error: TIME_ZONE_REQUIRED })
  .trim()
  .min(1, { error: TIME_ZONE_REQUIRED })
  // An empty box is already answered by the length check; asking the lookup too would
  // give one box two refusals.
  .refine((value) => value === "" || isTimeZone(value), {
    error: rule(
      "TIME_ZONE_INVALID",
      "A time zone has to be a region such as Europe/Berlin, or UTC",
    ),
  })
  // zod runs this after a failed `refine` too, so an unknown name keeps what was typed
  // and is answered by the refusal above.
  .overwrite((value) => canonicalTimeZone(value) ?? value);

/**
 * A zone as a response carries it: what the API stored, which its `Intl` accepted when the
 * listing was saved. Not checked again on the way in, because the reader's `Intl` is not the
 * API's — a browser with older zone data may not know a name the API does, and refusing it
 * would take down a whole page or list over one field.
 */
export const storedTimeZoneSchema = z.string().min(1);

/** `HH:mm`, on a 24-hour clock — the same pattern the columns' `CHECK`s hold. */
const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const checkInTimeSchema = z
  .string({
    error: rule("CHECK_IN_TIME_REQUIRED", "A check-in time is required"),
  })
  .regex(CLOCK, {
    error: rule(
      "CHECK_IN_TIME_INVALID",
      "A check-in time has to be written as HH:mm",
    ),
  });
