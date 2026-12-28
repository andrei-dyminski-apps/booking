import { tz } from "@date-fns/tz";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { z } from "zod";
import {
  CancellationPolicy,
  cancellationPolicySchema,
} from "./cancellation-policy.js";
import {
  checkInTimeSchema,
  storedTimeZoneSchema,
  timeZoneSchema,
} from "./check-in.js";
import { COUNTRY_CODES } from "./country.js";
import { dayMessage, earliestToday, isDay } from "./day.js";
import { rule } from "./error-code.js";
import { BASIS_POINTS, MAX_CHARGE } from "./money.js";
import { listingPhotoListSchema, readyPhotoSchema } from "./photo.js";
import { blank, PAGING } from "./query.js";

/**
 * What a single night may cost, in cents — just under a million in the currency itself.
 * High enough that no real nightly rate reaches it, low enough that a misplaced decimal
 * point still does — which is the only thing a ceiling on a price can usefully catch. It is
 * `MAX_CHARGE` itself, Stripe's ceiling for one charge (`money.ts`), so a night at the
 * ceiling is still a stay one payment can carry.
 *
 * The column carries the same number as a `CHECK` constraint
 * (`listings_price_within_contract`), and that is what keeps the two ends honest: this
 * schema guards every price that arrives over HTTP, and the constraint guards the writes
 * that never pass through it — the seed, a migration, an import — so a row this schema
 * would refuse to read back cannot be stored in the first place. Raising the ceiling means
 * raising both, in one change — and since this follows `MAX_CHARGE`, so does changing
 * `MAX_CHARGE`: the constraint is a literal in its migration, and nothing else moves it.
 */
const MAX_PRICE = MAX_CHARGE;

/**
 * The same number as a person reads it, in the currency itself. The locale is named rather
 * than left to the runtime for the reason the frontend's own formatter names one: a message
 * assembled on the server and a message assembled in the browser have to come out
 * identically.
 */
const MAX_PRICE_LABEL = (MAX_PRICE / 100).toLocaleString("en-US");

/**
 * How many guests a listing may sleep. It is a bound on two fields rather than one — the
 * capacity of a listing, and the `guests` a search filters by — and they are the same
 * question asked from either end, so the number is written once.
 */
const MAX_CAPACITY = 50;

/**
 * The deepest discount a listing may give for its non-refundable rate, in basis points. A
 * bound because the trade is a cheaper stay for the right to a refund: past half the price
 * it stops being a rate and becomes a sale nobody can undo. `bookings_discount_within_amount`
 * holds the same half on the column: rounded half up, the discount of an odd total at this
 * bound is one cent more than what is left, and never more than that.
 */
export const MAX_NON_REFUNDABLE_DISCOUNT_BPS = BASIS_POINTS / 2;

/** The shallowest one — a hundredth of the price; less is not a discount worth a refund. */
export const MIN_NON_REFUNDABLE_DISCOUNT_BPS = BASIS_POINTS / 100;

const percent = (bps: number): string => `${String(bps / 100)}%`;

const DISCOUNT_RANGE = rule(
  "DISCOUNT_OUT_OF_RANGE",
  `A non-refundable discount has to be between ${percent(MIN_NON_REFUNDABLE_DISCOUNT_BPS)} and ${percent(MAX_NON_REFUNDABLE_DISCOUNT_BPS)}`,
  {
    minimumBps: MIN_NON_REFUNDABLE_DISCOUNT_BPS,
    maximumBps: MAX_NON_REFUNDABLE_DISCOUNT_BPS,
  },
);

/**
 * Why a listing under the `NON_REFUNDABLE` policy offers no non-refundable rate: its
 * standard rate already refunds nothing, so the "rate" would be the same terms for less —
 * the discount pays for giving up a refund, and there is none to give up. The API answers a
 * `PATCH` that would leave the row so with the same words.
 */
export const RATE_UNDER_NON_REFUNDABLE_POLICY =
  "A listing whose cancellation policy already refunds nothing cannot offer a non-refundable rate";

/**
 * Why a `PATCH` moving a listing to another city or country without naming its check-in
 * address is refused (`LISTING_ADDRESS_CONFIRMATION_REQUIRED`). The edit form knows the
 * refusal before sending and words it with the same sentence.
 */
export const LISTING_ADDRESS_CONFIRMATION_REQUIRED =
  "Confirm or update the check-in address to change the city or country";

/**
 * The two rules every price on this contract obeys, as checks rather than as a wrapper
 * schema: `.check(...MONEY)` leaves each of them a plain number schema, so the one the
 * catalogue coerces out of a query string and the one a body carries stay the kinds they
 * are and the API still reads a price off `listingSchema.shape` to validate a cursor with.
 *
 * A price is a whole number of cents. A fraction is refused rather than rounded, because
 * rounding it would store a price nobody sent.
 */
const MONEY = [
  z.lte(MAX_PRICE, {
    error: rule(
      "PRICE_TOO_HIGH",
      `A price may not be above ${MAX_PRICE_LABEL}`,
      { maximumCents: MAX_PRICE },
    ),
  }),
  z.refine<number>(Number.isSafeInteger, {
    error: rule(
      "PRICE_NOT_WHOLE_CENTS",
      "A price may not be finer than a cent",
    ),
  }),
];

/**
 * What a number field says when what arrived was not a number at all — a box left empty,
 * or text nothing could read as one.
 *
 * Zod's own wording for that is `Invalid input: expected number, received undefined`,
 * which names the type system rather than the thing being asked for. It reaches two
 * audiences that both deserve better: the API answers a malformed body with it, and the
 * browser puts it under the box as the field is left, because a form here validates
 * against this very schema before it sends anything.
 *
 * `invalid_type` needs a callback where every other rule takes a plain `message`, and that
 * is the whole reason this exists: a bound is one rule with one thing to say, while "not a
 * number" covers both a box left empty and text nothing could read. Returning `undefined`
 * for anything else hands the issue back to the message its own rule gave it.
 */
const numberMessage =
  (missing: ReturnType<typeof rule>, notANumber: ReturnType<typeof rule>) =>
  (issue: z.core.$ZodRawIssue): string | undefined => {
    if (issue.code !== "invalid_type") return undefined;

    return issue.input === undefined ? missing(issue) : notANumber(issue);
  };

/**
 * One night's price, worded after the box it is typed into. The default price of a listing
 * and every exception to it obey the same rules — more than zero, to the cent, under the
 * ceiling — so the rules are written once and only the subject of the sentence differs.
 */
const nightPrice = (subject: string) =>
  z
    .number({
      error: numberMessage(
        rule("PRICE_REQUIRED", `${subject} is required`),
        rule("PRICE_NOT_A_NUMBER", `${subject} must be a number`),
      ),
    })
    .positive({
      error: rule("PRICE_NOT_POSITIVE", `${subject} must be more than zero`),
    })
    .check(...MONEY)
    .brand<"Cents">();

/**
 * A city as the host spells it, matched by the catalogue as a part of it in any case. It is
 * NFC-normalized so that "Montréal" typed with a combining accent is the same city as the
 * one typed with a precomposed letter, and refuses NUL, which PostgreSQL text cannot hold.
 */
const citySchema = z
  .string({ error: rule("CITY_REQUIRED", "A city is required") })
  .trim()
  .normalize()
  .min(1, { error: rule("CITY_REQUIRED", "A city is required") })
  .max(100, {
    error: rule(
      "CITY_TOO_LONG",
      "The city may not be longer than 100 characters",
      { maximum: 100 },
    ),
  })
  .refine((value) => !value.includes("\0"), {
    error: rule("CITY_INVALID", "Enter a valid city"),
  });

/**
 * The shortest city the catalogue searches for. It is matched as a part of the column, and
 * three characters are exactly one trigram — the unit of `listings_city_trgm_idx`, so a
 * shorter search could not use the index at all. The same floor as `LOOKUP_MIN_LENGTH`,
 * which this module cannot import: `lookup.ts` reaches it through `booking.ts`.
 */
export const CITY_SEARCH_MIN_LENGTH = 3;

const citySearchSchema = citySchema.min(CITY_SEARCH_MIN_LENGTH, {
  error: rule(
    "CITY_SEARCH_TOO_SHORT",
    `Type at least ${CITY_SEARCH_MIN_LENGTH} characters of the city`,
    { minimum: CITY_SEARCH_MIN_LENGTH },
  ),
});

/** An ISO 3166-1 alpha-2 code, upper-cased: `listings_country_code_format` holds the column to it. */
const countryCodes = new Set(COUNTRY_CODES);
const countrySchema = z
  .string({ error: rule("COUNTRY_REQUIRED", "A country is required") })
  .trim()
  .toUpperCase()
  .min(1, {
    error: rule("COUNTRY_REQUIRED", "A country is required"),
    // An empty box is one refusal, not also a code off the list.
    abort: true,
  })
  .refine((code) => countryCodes.has(code), {
    error: rule("COUNTRY_UNKNOWN", "Choose a country from the list"),
  });

/**
 * A country as a response carries it: what the API stored, which the database holds to two
 * upper-case letters. Not checked against `COUNTRY_CODES` again on the way in, for the
 * reason `storedTimeZoneSchema` is not: the reader's build of the list is not the API's —
 * a web deployed before or after the API may not know a code the other does, and refusing
 * it would take down a whole page or list over one field.
 */
const storedCountrySchema = z.string().length(2);

function coordinate(limit: number, message: string) {
  const error = rule("ADDRESS_COORDINATES_INVALID", message);
  return z.number({ error }).min(-limit, { error }).max(limit, { error });
}

const latitudeSchema = coordinate(90, "Enter a latitude between −90 and 90");
const longitudeSchema = coordinate(
  180,
  "Enter a longitude between −180 and 180",
);

/**
 * How far, in metres, a listing's public `location` may lie from the exact point of its
 * address. The listing page draws a circle of this radius around the public point, and the
 * true place is always inside it.
 */
export const APPROXIMATE_LOCATION_RADIUS_M = 400;

/**
 * A place to stay, owned by exactly one account.
 *
 * `pricePerNightCents` is in whole cents of `CURRENCY` — 12050 is a hundred and twenty
 * fifty — like every amount of money on this contract; `money.ts` says why. The ceiling is
 * what a single night may cost.
 */
export const listingSchema = z.object({
  id: z.uuid(),
  ownerId: z.uuid(),
  title: z
    .string()
    .trim()
    .min(3, {
      error: rule("TITLE_TOO_SHORT", "A title needs at least 3 characters", {
        minimum: 3,
      }),
    })
    .max(100, {
      error: rule(
        "TITLE_TOO_LONG",
        "A title may not be longer than 100 characters",
        { maximum: 100 },
      ),
    }),
  description: z
    .string()
    .trim()
    .min(10, {
      error: rule(
        "DESCRIPTION_TOO_SHORT",
        "A description needs at least 10 characters",
        { minimum: 10 },
      ),
    })
    .max(2000, {
      error: rule(
        "DESCRIPTION_TOO_LONG",
        "A description may not be longer than 2000 characters",
        { maximum: 2000 },
      ),
    }),
  /**
   * Where the place is: both required, because a guest choosing a stay needs to know where it
   * is, and the catalogue's destination filter reads them.
   */
  city: citySchema,
  country: storedCountrySchema,
  pricePerNightCents: nightPrice("A price per night"),
  capacity: z
    .int({
      error: numberMessage(
        rule("CAPACITY_REQUIRED", "A capacity is required"),
        rule(
          "CAPACITY_NOT_A_WHOLE_NUMBER",
          "A capacity must be a whole number",
        ),
      ),
    })
    .min(1, {
      error: rule(
        "CAPACITY_TOO_SMALL",
        "A listing has to sleep at least one guest",
        { minimum: 1 },
      ),
    })
    .max(MAX_CAPACITY, {
      error: rule(
        "CAPACITY_TOO_LARGE",
        `A listing may not sleep more than ${String(MAX_CAPACITY)} guests`,
        { maximum: MAX_CAPACITY },
      ),
    }),
  /**
   * What a guest's cancellation refunds, and until when (`CANCELLATION_TERMS`). Every
   * booking copies it when the hold is taken.
   */
  cancellationPolicy: cancellationPolicySchema,
  /**
   * What the listing takes off a stay booked at its non-refundable rate, in basis points,
   * or `null` when it offers no such rate. A booking at that rate is frozen under the
   * `NON_REFUNDABLE` policy whatever `cancellationPolicy` says — see `quoteStay`.
   */
  nonRefundableDiscountBps: z
    .int({ error: DISCOUNT_RANGE })
    .min(MIN_NON_REFUNDABLE_DISCOUNT_BPS, { error: DISCOUNT_RANGE })
    .max(MAX_NON_REFUNDABLE_DISCOUNT_BPS, { error: DISCOUNT_RANGE })
    .nullable(),
  /**
   * Where the place is, as an IANA zone (`Europe/Berlin`), and when a guest may arrive on
   * the check-in day, `HH:mm` on that zone's clock. Every booking copies both: the moment
   * of arrival is what a stay's refund windows and its payout are measured from
   * (`checkInInstant`).
   */
  timeZone: storedTimeZoneSchema,
  checkInTime: checkInTimeSchema,
  /**
   * Roughly where the place is — never the address. The server draws it at random within
   * `APPROXIMATE_LOCATION_RADIUS_M` of the exact point of the private address when the
   * listing is created, and again only when the exact point moves out of that circle, so
   * the true place is always inside it and reads cannot average it out.
   */
  location: z.object({ latitude: latitudeSchema, longitude: longitudeSchema }),
  /** The first of the listing's photos a visitor can be shown, `null` while there is none. */
  cover: readyPhotoSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/**
 * The days of the week a price can be set for, Monday first — the order a calendar here
 * draws them in.
 */
export const weekdaySchema = z.enum([
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
]);

const WEEKDAY_PRICE = nightPrice("A weekday price").optional();

/**
 * A price for every night that falls on a given day of the week. A day left out costs the
 * default price; an object rather than a list, because a day can have one price or none
 * and a list would need a rule against naming Friday twice.
 *
 * Strict, unlike the other objects here: a `PATCH` carrying `pricing` replaces the whole
 * set, so a key zod stripped as unknown — `Fri`, `friday` — would be a save that answers
 * `200` and quietly takes every weekday price away.
 */
const weekdayPricesSchema = z.strictObject(
  {
    mon: WEEKDAY_PRICE,
    tue: WEEKDAY_PRICE,
    wed: WEEKDAY_PRICE,
    thu: WEEKDAY_PRICE,
    fri: WEEKDAY_PRICE,
    sat: WEEKDAY_PRICE,
    sun: WEEKDAY_PRICE,
  } satisfies Record<z.infer<typeof weekdaySchema>, typeof WEEKDAY_PRICE>,
  {
    error: (issue) =>
      issue.code === "unrecognized_keys"
        ? rule(
            "WEEKDAY_INVALID",
            `Not a day of the week: ${issue.keys.join(", ")}`,
            { keys: issue.keys },
          )(issue)
        : undefined,
  },
);

/**
 * How many single dates a listing may price on its own. A year of them is more than any
 * owner sets by hand, and the bound is what keeps `GET /listings/:id` — public and cached
 * — from carrying a list nobody can see the end of.
 */
const MAX_DATE_PRICES = 366;

/** The night that starts on `date` — the check-in day of a stay, never its check-out. */
const datePriceSchema = z.object({
  date: z.iso.date({
    error: dayMessage(
      "A date is required",
      "A date must be written as YYYY-MM-DD",
    ),
  }),
  priceCents: nightPrice("A price for the date"),
});

/**
 * What a write may set a date price for. A night already over everywhere is a rule nobody
 * can meet any more, so a write refuses one; the read does not, because a cached answer
 * outlives the midnight that made one of its dates the past, and refusing to parse it would
 * take the whole listing page down for a night that no longer matters.
 *
 * The bound is the earliest today of any zone (`earliestToday`), not UTC's: a listing west
 * of Greenwich still sells tonight after midnight UTC (`isCheckInDayPast`), and the price of
 * that night has to stay settable — and survive a save, which replaces the dates whole.
 */
const datePriceInputSchema = datePriceSchema.refine(
  (entry) => !isDay(entry.date) || entry.date >= earliestToday(),
  {
    error: rule("DATE_PRICE_IN_PAST", "A date price cannot be in the past"),
    path: ["date"],
  },
);

/**
 * The list of date prices, bounded and with one price per date. Two prices for one night
 * would leave the rule that picks between them to whichever row a query returns first. A
 * row whose date is not a day yet is left to its own message rather than counted.
 */
const datePrices = <Entry extends typeof datePriceSchema>(entry: Entry) =>
  z
    .array(entry)
    .max(MAX_DATE_PRICES, {
      error: rule(
        "DATE_PRICES_TOO_MANY",
        `A listing may not price more than ${String(MAX_DATE_PRICES)} dates on their own`,
        { maximum: MAX_DATE_PRICES },
      ),
    })
    .refine(
      (entries) => {
        const days = entries.map(({ date }) => date).filter(isDay);

        return new Set(days).size === days.length;
      },
      {
        error: rule(
          "DATE_PRICE_DUPLICATED",
          "Each date may only have one price",
        ),
      },
    );

/**
 * Every exception to a listing's default price. What a night costs is decided in one
 * order, and it is part of what these fields mean: a price for that very date, then one
 * for its day of the week, then `pricePerNightCents`. The most specific rule wins because it is
 * the one somebody set deliberately for that night — a holiday is a Friday too.
 * `nightlyPrice` (`pricing.ts`) is that order as code, the one both sides price a night by.
 *
 * The default stays on the listing itself — it is what the catalogue shows, filters and
 * sorts by, and that is why the exceptions travel only with one listing rather than with
 * every row of a page.
 */
export const listingPricingSchema = z.object({
  weekdays: weekdayPricesSchema,
  dates: datePrices(datePriceSchema),
});

/** The same, as a write sets it: `datePriceInputSchema` refuses a date in the past. */
const listingPricingInputSchema = listingPricingSchema.extend({
  dates: datePrices(datePriceInputSchema),
});

/**
 * What a stay names, carried on the booking that names it.
 *
 * A booking outlives the offer it was taken against — retiring a listing leaves the row
 * where it is, precisely so a guest's stay can go on saying where it was — and nothing on
 * the API surface used to resolve it: `GET /listings/:id` answers `404` to everybody once
 * a listing is retired, the guest holding the booking included. Rather than personalising
 * that read, which is public and cached by URL, the booking answers the question itself:
 * the title and the price are what a "my bookings" row shows, and they are read whether or
 * not the listing is still offered. `listingId` next to it stays the identifier, so the
 * summary carries no `id` of its own.
 */
export const listingSummarySchema = listingSchema.pick({
  title: true,
  pricePerNightCents: true,
});

/**
 * One listing as its own page reads it: the row, and every exception to its default
 * price. Only `GET /listings/:id` answers with it — a page of the catalogue carries the
 * default alone, and the exceptions are what a guest choosing dates on one listing needs.
 */
export const listingDetailSchema = listingSchema.extend({
  pricing: listingPricingSchema,
  /** Every photo a visitor can be shown, in the host's order; the first is the `cover`. */
  photos: z.array(readyPhotoSchema),
});

const addressText = z
  .string()
  .trim()
  .normalize()
  // JSONB rejects NUL and unpaired UTF-16 surrogates, even escaped.
  .refine((value) => !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value), {
    error: rule("ADDRESS_FIELD_INVALID", "Enter valid address text"),
  });

const addressLine = addressText.max(200, {
  error: rule("ADDRESS_FIELD_TOO_LONG", "Use at most 200 characters", {
    maximum: 200,
  }),
});
const addressField = addressText.max(100, {
  error: rule("ADDRESS_FIELD_TOO_LONG", "Use at most 100 characters", {
    maximum: 100,
  }),
});

/** An optional part is left out rather than sent empty, so no stored address holds `""`. */
const notBlank = {
  error: rule("ADDRESS_FIELD_INVALID", "Leave the field out instead of empty"),
};

const addressFields = z.object({
  addressLine1: addressLine.min(1, {
    error: rule("ADDRESS_REQUIRED", "Enter the street address"),
  }),
  addressLine2: addressLine.min(1, notBlank).optional(),
  postalCode: addressField.min(1, notBlank).optional(),
  district: addressField.min(1, notBlank).optional(),
  /**
   * The exact point, required: the maps draw from it, and the public `location` of a
   * listing is derived from it on the server. Inside the address so that every rule guarding
   * the address — who reads it, who may correct it, what a stay keeps — guards it too.
   */
  latitude: latitudeSchema,
  longitude: longitudeSchema,
});

/**
 * The private street address a listing is reached by, required of every listing — never on
 * a public read. Its owner and an admin read it through `GET /listings/:id/edit`; a stay
 * carries it as `bookingAddressSchema`. The city and the country are the listing's own
 * fields, so they are not repeated here.
 */
export const listingAddressSchema = addressFields;
/**
 * `locationLocked`: a pending or previously paid booking fixes the city and the country —
 * a stay's history keeps naming the property it was at. `addressLocked`: a guest with a
 * stay still ahead (a pending request, or a confirmed stay whose check-out day has not
 * passed and that was not ended early) is due at the stored address, so only an admin may
 * correct it.
 *
 * `photos` are all of them here, the ones not ready included. `photoUploads` says whether
 * this deployment has a bucket to upload to; without one the form offers no upload.
 */
export const editableListingSchema = listingDetailSchema.extend({
  address: listingAddressSchema,
  photos: listingPhotoListSchema,
  photoUploads: z.boolean(),
  locationLocked: z.boolean(),
  addressLocked: z.boolean(),
  retired: z.boolean(),
});

/**
 * The listing's address as a stay shows it, with the listing's city and country — read off
 * the listing while a stay is still ahead, and preserved once it is not — completed, ended
 * early, cancelled or expired — when the listing's address or place changes. An admin's
 * correction of the address is not such a change: it reaches every stay still reading it.
 */
export const bookingAddressSchema = listingAddressSchema.safeExtend({
  city: citySchema,
  country: storedCountrySchema,
});

export type ListingAddress = z.infer<typeof listingAddressSchema>;
export type EditableListing = z.infer<typeof editableListingSchema>;
export type BookingAddress = z.infer<typeof bookingAddressSchema>;

/**
 * An address, or the edit form's draft of one, whose coordinates may not be typed in yet.
 */
type ComparableAddress = Omit<ListingAddress, "latitude" | "longitude"> & {
  latitude: number | undefined;
  longitude: number | undefined;
};

/**
 * Whether two addresses say the same thing, part by part — an absent optional part and an
 * empty one alike, the text compared as the schema stores it. The API decides by it whether
 * a `PATCH` corrected the address; the edit form, whether its boxes still hold the stored one.
 */
export function sameAddress(
  a: ComparableAddress,
  b: ComparableAddress,
): boolean {
  const text = (value: string | undefined) => (value ?? "").trim().normalize();

  return (
    text(a.addressLine1) === text(b.addressLine1) &&
    text(a.addressLine2) === text(b.addressLine2) &&
    text(a.postalCode) === text(b.postalCode) &&
    text(a.district) === text(b.district) &&
    a.latitude === b.latitude &&
    a.longitude === b.longitude
  );
}

/**
 * `ownerId` is omitted rather than optional: the owner is the signed-in user, taken from
 * the session on the server. Accepting it from the client would make the field a way to
 * create a listing in somebody else's name — the same reason the price of a stay is
 * computed by the server in phase 6 instead of being sent along with the booking.
 */
const listingInputFields = listingSchema
  .omit({
    id: true,
    ownerId: true,
    location: true,
    cover: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    /**
     * Optional: a listing created without one is `FLEXIBLE`, the database's default, and a
     * `PATCH` without one leaves it as it was. No `.default()` here, because the `PATCH`
     * schema is this one made partial, and a default would reset the policy of every
     * listing whose save did not mention it.
     */
    cancellationPolicy: cancellationPolicySchema.optional(),
    /**
     * Optional for the reason the policy is: a listing created without it offers no
     * non-refundable rate, and a `PATCH` without it leaves the rate as it was. `null`
     * withdraws the rate; the stays already booked at it keep their discount and policy.
     */
    nonRefundableDiscountBps:
      listingSchema.shape.nonRefundableDiscountBps.optional(),
    /**
     * Checked against `COUNTRY_CODES` on the way in, unlike the stored code a response
     * carries — see `storedCountrySchema`.
     */
    country: countrySchema,
    /**
     * Required on create; left out, a `PATCH` keeps the stored address. A `PATCH` that
     * moves the listing to another city or country has to name the address too — the same
     * one to keep it — or it is refused (`LISTING_ADDRESS_CONFIRMATION_REQUIRED`). A pending
     * or previously paid booking locks the city and country. While a guest's stay is still
     * ahead, only an admin can correct the address. Guests with confirmed stays ahead are
     * told of a corrected address, and the owner of one corrected by somebody else.
     */
    address: listingAddressSchema,
    /**
     * Optional for the reason the policy is: a listing created without them is in UTC with
     * check-in at 15:00, the database's defaults, and a `PATCH` without them leaves them as
     * they were. The stays already booked keep the ones they copied.
     */
    timeZone: timeZoneSchema.optional(),
    checkInTime: checkInTimeSchema.optional(),
    /**
     * Optional, and replaced whole when present: a listing created without it costs its
     * default price every night, and a `PATCH` without it leaves the exceptions as they
     * were. A `PATCH` with it is the complete set — a date missing from the list is a date
     * that no longer has a price of its own — because a form shows every exception at
     * once, and a merge would have no way to say that one was taken away.
     */
    pricing: listingPricingInputSchema.optional(),
  });

/**
 * A body naming both the `NON_REFUNDABLE` policy and a discount is refused here, on the
 * discount, where the listing form shows the box. A `PATCH` naming one of them can still
 * meet the other on the row, which no schema sees: `listings_rate_beside_refundable_policy`
 * holds the pair on the table, and the API answers it with `RATE_UNDER_NON_REFUNDABLE_POLICY`.
 */
function withRateRule<
  T extends z.ZodType<{
    cancellationPolicy?: CancellationPolicy | undefined;
    nonRefundableDiscountBps?: number | null | undefined;
  }>,
>(schema: T): T {
  return schema.refine(
    (listing) =>
      listing.cancellationPolicy !== CancellationPolicy.NON_REFUNDABLE ||
      listing.nonRefundableDiscountBps == null,
    {
      error: rule(
        "RATE_UNDER_NON_REFUNDABLE_POLICY",
        RATE_UNDER_NON_REFUNDABLE_POLICY,
      ),
      path: ["nonRefundableDiscountBps"],
    },
  );
}

export const createListingSchema = withRateRule(listingInputFields);

/**
 * A PATCH body: any subset of the editable fields, but not an empty one — an update that
 * changes nothing is a mistake on the caller's side rather than a no-op worth storing.
 * Made partial from the fields rather than from `createListingSchema`: zod refuses to make
 * a schema with a refinement partial, so the rate's rule is applied to each on its own.
 */
export const updateListingSchema = withRateRule(
  listingInputFields
    .partial()
    .extend({
      /**
       * The listing's `updatedAt` as the caller last read it — the version an edit was made
       * against. Given, the `PATCH` is refused with `LISTING_CHANGED` (`409`) when the row
       * has been saved since, so a form opened before somebody else's save cannot write its
       * stale copy over it. Left out, the last save wins, as before.
       */
      expectedUpdatedAt: z.iso
        .datetime({
          error: rule(
            "LISTING_VERSION_MALFORMED",
            "Send the listing's updatedAt as it was read",
          ),
        })
        .optional(),
    })
    .refine(
      (listing) =>
        Object.keys(listing).some((key) => key !== "expectedUpdatedAt"),
      {
        error: rule(
          "NO_FIELDS_PROVIDED",
          "At least one field must be provided",
        ),
      },
    ),
);

export const listingListSchema = z.array(listingSchema);

/**
 * How the catalogue is ordered, as the client asks for it. Four values rather than a field
 * and a direction: the two halves are not independent — the tiebreaker of a keyset page
 * has to follow the direction of the key it breaks ties in, or one btree can no longer
 * answer both ways round — so what a client picks is the whole ordering, and the index
 * behind each one is the server's business.
 *
 * `newest` is the default because a catalogue with nothing asked of it shows what has just
 * appeared; the pair below orders by what a visitor actually compares listings on.
 */
export const listingSortSchema = z.enum([
  "newest",
  "oldest",
  "priceDesc",
  "priceAsc",
]);

/** A day in a query string, worded after the parameter it is read from. */
const queryDay = (subject: string) =>
  z.iso.date({
    error: dayMessage(
      `${subject} is required`,
      `${subject} must be written as YYYY-MM-DD`,
    ),
  });

/**
 * A box on the map, in degrees: the catalogue's `bounds`, as the map on its screen reports
 * the area in view. `west > east` is not a mistake but a box across the antimeridian — a
 * map of the Pacific — and every reader of the box has to take it in two halves.
 */
export type MapBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

/**
 * A decimal in degrees as a URL spells one: an optional minus, digits, an optional fraction.
 * Narrower than `Number`, which would also take `""`, `" 1"`, `1e2`, `0x10` and `Infinity` —
 * spellings no map writes, and each of them a second address for the same box.
 */
const DEGREES = /^-?\d{1,3}(\.\d{1,15})?$/;

/** `south,west,north,east` read as numbers within range, or `undefined` for anything else. */
function readMapBounds(value: string): MapBounds | undefined {
  const parts = value.split(",");

  if (parts.length !== 4 || !parts.every((part) => DEGREES.test(part))) {
    return undefined;
  }

  // The length is checked above; the defaults only satisfy `noUncheckedIndexedAccess`,
  // and a `NaN` would fail the ranges below anyway.
  const [south = NaN, west = NaN, north = NaN, east = NaN] = parts.map(Number);

  const latitudes = [south, north].every((degrees) => Math.abs(degrees) <= 90);
  const longitudes = [west, east].every((degrees) => Math.abs(degrees) <= 180);

  return latitudes && longitudes ? { south, west, north, east } : undefined;
}

/**
 * How many decimals of a degree a box keeps in a URL: five is about a metre, finer than any
 * map on a screen can tell apart, so one box has one address however the map reported it.
 */
const MAP_BOUNDS_DECIMALS = 5;

function roundDegrees(value: number, direction: "nearest" | "down" | "up") {
  const nearest = Number(value.toFixed(MAP_BOUNDS_DECIMALS));
  const step = 10 ** -MAP_BOUNDS_DECIMALS;

  if (direction === "down" && nearest > value) {
    return Number((nearest - step).toFixed(MAP_BOUNDS_DECIMALS));
  }
  if (direction === "up" && nearest < value) {
    return Number((nearest + step).toFixed(MAP_BOUNDS_DECIMALS));
  }
  return nearest;
}

/**
 * A box as the catalogue's `bounds` parameter carries it — `south,west,north,east`, each
 * rounded to `MAP_BOUNDS_DECIMALS`. The one spelling both the frontend's links and its call
 * to the API write, so the canonical address of a box and the question put to the API agree.
 * A box from the map can round outward to keep every point in view inside the search.
 */
export function mapBoundsParam(
  { south, west, north, east }: MapBounds,
  rounding: "nearest" | "outward" = "nearest",
): string {
  const lower = rounding === "outward" ? "down" : "nearest";
  const upper = rounding === "outward" ? "up" : "nearest";
  let roundedWest = roundDegrees(west, lower);
  let roundedEast = roundDegrees(east, upper);

  // When rounding closes or overlaps the gap, the wrapped box covers every longitude.
  if (west > east && roundedWest <= roundedEast) {
    roundedWest = -180;
    roundedEast = 180;
  }

  return [
    roundDegrees(south, lower),
    roundedWest,
    roundDegrees(north, upper),
    roundedEast,
  ].join(",");
}

/**
 * `bounds` of the catalogue query: a box the listings' public points have to fall inside.
 * One code for a box that cannot be read and another for one upside down, so the second
 * can say what is wrong with it. Each rule and the transform read the four numbers again,
 * which is cheaper to follow than a schema of its own for the parts.
 */
const mapBoundsSchema = z
  .string()
  .refine((value) => readMapBounds(value) !== undefined, {
    error: rule(
      "MAP_BOUNDS_INVALID",
      "The map area must be south,west,north,east in degrees, latitudes within ±90 and longitudes within ±180",
    ),
    abort: true,
  })
  .refine(
    (value) => {
      const bounds = readMapBounds(value);
      return bounds === undefined || bounds.south <= bounds.north;
    },
    {
      error: rule(
        "MAP_BOUNDS_INVERTED",
        "The south edge of the map area must not be above its north edge",
      ),
    },
  )
  // The first rule aborts on anything `readMapBounds` cannot read, so the fallback is
  // never taken; it is there because the reader's type admits `undefined`.
  .transform((value) => readMapBounds(value) ?? z.NEVER);

/**
 * The catalogue query, as it arrives in the URL: `searchParams` on the frontend and a
 * query string here, so every value is a string until it is coerced. The filters live
 * there rather than in a body because a search that cannot be linked to is not a search —
 * the same reason this is a `GET`.
 *
 * `from`/`to` filter by availability and are all-or-nothing: one date alone is a half
 * question ("free from the 3rd" until when?), and answering it by guessing the other end
 * would quietly return a different list than the one that was asked for.
 *
 * `ownerId` narrows the catalogue to one owner's listings. It is no secret — every listing
 * already carries its `ownerId` — and it is what the admin's section follows from an
 * account to what that account offers.
 *
 * `bounds` narrows it to the area of the map on the catalogue's screen, by each listing's
 * public `location` — the point a visitor sees on that map, never the exact one.
 *
 * `cursor` and `limit` are the pair every paged read here takes, so they are spread in
 * from `PAGING` rather than spelled out — what they are and why the cursor travels with
 * the `sort` it was issued under is written down there, once for both resources.
 */
export const listingQuerySchema = z
  .object({
    ownerId: blank(z.uuid().optional()),
    city: blank(citySearchSchema.optional()),
    country: blank(countrySchema.optional()),
    from: blank(queryDay("A check-in date").optional()),
    to: blank(queryDay("A check-out date").optional()),
    minPriceCents: blank(
      z.coerce
        .number()
        .nonnegative()
        .check(...MONEY)
        .brand<"Cents">()
        .optional(),
    ),
    maxPriceCents: blank(
      z.coerce
        .number()
        .positive()
        .check(...MONEY)
        .brand<"Cents">()
        .optional(),
    ),
    guests: blank(z.coerce.number().int().min(1).max(MAX_CAPACITY).optional()),
    bounds: blank(mapBoundsSchema.optional()).describe(
      "The map area as south,west,north,east in degrees; west above east crosses the antimeridian",
    ),
    sort: blank(listingSortSchema.default("newest")),
    ...PAGING,
  })
  .refine((query) => (query.from === undefined) === (query.to === undefined), {
    error: rule(
      "SEARCH_DATES_INCOMPLETE",
      "Filtering by dates needs both a check-in and a check-out date",
    ),
    path: ["to"],
  })
  .refine(
    (query) =>
      query.from === undefined ||
      query.to === undefined ||
      query.from < query.to,
    {
      error: rule(
        "CHECK_OUT_NOT_AFTER_CHECK_IN",
        "Check-out date must be later than check-in date",
      ),
      path: ["to"],
    },
  )
  .refine(
    (query) =>
      query.minPriceCents === undefined ||
      query.maxPriceCents === undefined ||
      query.minPriceCents <= query.maxPriceCents,
    {
      error: rule(
        "PRICE_RANGE_INVERTED",
        "The lowest price must not be above the highest",
      ),
      path: ["maxPriceCents"],
    },
  );

/**
 * One page of the catalogue. `nextCursor` is `null` on the last page — the client asks for
 * the next one by handing it back, and never by counting rows: an offset shifts under a
 * listing published while somebody is paging, and a keyset cursor does not.
 */
export const listingPageSchema = z.object({
  items: listingListSchema,
  nextCursor: z.string().nullable(),
  previousCursor: z.string().optional(),
});

/**
 * The window a calendar asks about. Both dates are required: there is nothing to draw
 * otherwise.
 *
 * The ceiling on its width is the same parameter `limit` is on the catalogue — the one a
 * client could use to ask for everything at once. This read is public and answers with
 * every stay it finds, so without a bound `?from=0001-01-01&to=9999-12-31` is a request
 * for the whole booking history of a listing. A year is more than any calendar draws.
 */
const MAX_WINDOW_NIGHTS = 366;

const IN_UTC = { in: tz("UTC") };

/** Whole nights between two `YYYY-MM-DD` dates, both read as days in UTC. */
const nights = (from: string, to: string): number =>
  differenceInCalendarDays(
    parseISO(to, IN_UTC),
    parseISO(from, IN_UTC),
    IN_UTC,
  );

export const availabilityQuerySchema = z
  .object({
    from: queryDay("The start of the window"),
    to: queryDay("The end of the window"),
  })
  .refine((window) => window.from < window.to, {
    error: rule(
      "WINDOW_END_NOT_AFTER_START",
      "The end of the window must be later than its start",
    ),
    path: ["to"],
  })
  .refine(
    (window) =>
      window.from >= window.to ||
      nights(window.from, window.to) <= MAX_WINDOW_NIGHTS,
    {
      error: rule(
        "WINDOW_TOO_WIDE",
        `The window may not be wider than ${String(MAX_WINDOW_NIGHTS)} nights`,
        { maximum: MAX_WINDOW_NIGHTS },
      ),
      path: ["to"],
    },
  );

/** A stay's nights, check-out exclusive — the same half-open range the database excludes on. */
export const bookedRangeSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});

/**
 * When a listing is taken, for the window that was asked about. Only the ranges that still
 * hold their slot are here — a cancelled stay and a lapsed hold are free nights again —
 * and a range that reaches past either end of the window is returned whole rather than
 * clipped, because a calendar drawing the last day needs to know the stay continues.
 */
export const listingAvailabilitySchema = z.object({
  listingId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
  booked: z.array(bookedRangeSchema),
});

export type Listing = z.infer<typeof listingSchema>;
export type ListingDetail = z.infer<typeof listingDetailSchema>;
export type ListingPricing = z.infer<typeof listingPricingSchema>;
export type Weekday = z.infer<typeof weekdaySchema>;
export type ListingSort = z.infer<typeof listingSortSchema>;
export type ListingSummary = z.infer<typeof listingSummarySchema>;
export type ListingQuery = z.infer<typeof listingQuerySchema>;
export type ListingPage = z.infer<typeof listingPageSchema>;
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;
export type BookedRange = z.infer<typeof bookedRangeSchema>;
export type ListingAvailability = z.infer<typeof listingAvailabilitySchema>;
export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
