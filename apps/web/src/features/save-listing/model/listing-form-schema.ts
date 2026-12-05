import { z } from "zod";
import {
  BASIS_POINTS,
  CancellationPolicy,
  createListingSchema,
  DEFAULT_TIME_ZONE,
  listingAddressSchema,
  NEW_LISTING_CHECK_IN_TIME,
  type CancellationPolicy as PolicyName,
  type CreateListingInput,
  type EditableListing,
  type ListingAddress,
  type Weekday,
  weekdaySchema,
} from "@repo/contracts";
import { centsFromInput, inputOfCents } from "#shared/lib";

/** The check-in address as six text boxes, the street and the coordinates required — see `addressFromBoxes`. */
const addressBoxes = z.object({
  addressLine1: z.string(),
  addressLine2: z.string(),
  postalCode: z.string(),
  district: z.string(),
  latitude: z.string(),
  longitude: z.string(),
});

export const addressFormSchema = z.object({
  address: addressBoxes.transform(addressFromBoxes).pipe(listingAddressSchema),
});

export type AddressFormValues = z.input<typeof addressFormSchema>;
export type AddressFormOutput = z.output<typeof addressFormSchema>;

/**
 * What the boxes of the listing form hold. A price is typed in the currency — `120.50` —
 * and travels in cents, so its box holds the text as typed and the schema below converts
 * it. The boxes keep the contract's names (`pricePerNightCents`, `priceCents`) although
 * what they hold is not cents yet: a refusal comes back under the contract's path, from
 * the browser's parse and from the API's alike, and one name for both is what puts it
 * under the right box.
 */
export type ListingFormValues = {
  title: string;
  description: string;
  city: string;
  country: string;
  address: z.infer<typeof addressBoxes>;
  pricePerNightCents: string;
  /** `setValueAs: toNumber` has already made it a number, or `undefined` for an empty box. */
  capacity: number | undefined;
  cancellationPolicy: PolicyName;
  /** Whether the listing offers a non-refundable rate at all — the switch. */
  offersNonRefundable: boolean;
  /**
   * The rate's discount as a percentage typed into the box — `15` — under the contract's
   * name for the reason the prices keep theirs. Read only while the switch is on.
   */
  nonRefundableDiscountBps: string;
  /** An IANA zone, typed or picked out of the browser's suggestions. */
  timeZone: string;
  /** `HH:mm`, as a time box hands it over. */
  checkInTime: string;
  pricing: {
    weekdays: Partial<Record<Weekday, string>>;
    dates: { date: string; priceCents: string }[];
  };
};

const priceBox = z.string().catch("");

/**
 * The boxes onto the contract: every price through `centsFromInput`, everything else as it
 * is, and then `createListingSchema` — which is what refuses and words every rule, so the
 * form states none of its own. The step in between is typed `unknown` on purpose: what it
 * produces is a claim the contract is about to judge, not a `CreateListingInput` yet.
 */
export const listingFormSchema = z
  .object({
    // Only the shape the conversion reads is checked here; what the boxes hold is judged by
    // the contract below, so the rest passes through untouched. A price that is not text at
    // all — a box set or reset to nothing — reads as an empty one, so the refusal is the
    // contract's "required" rather than zod's own "expected string".
    title: z.custom<string>(),
    description: z.custom<string>(),
    city: z.custom<string>(),
    country: z.custom<string>(),
    address: addressBoxes,
    pricePerNightCents: priceBox,
    capacity: z.custom<number | undefined>(),
    cancellationPolicy: z.custom<PolicyName>(),
    offersNonRefundable: z.boolean(),
    nonRefundableDiscountBps: z.string().catch(""),
    timeZone: z.custom<string>(),
    checkInTime: z.custom<string>(),
    pricing: z.object({
      weekdays: z.partialRecord(weekdaySchema, priceBox),
      dates: z.array(
        z.object({ date: z.custom<string>(), priceCents: priceBox }),
      ),
    }),
  })
  .transform(({ offersNonRefundable, ...values }): unknown => ({
    ...values,
    address: addressFromBoxes(values.address),
    pricePerNightCents: centsFromInput(values.pricePerNightCents),
    // Off is `null`, which withdraws the rate on an edit, and so is the `NON_REFUNDABLE`
    // policy, beside which the switch is drawn off whatever it holds. On, an empty box is
    // `NaN` and is refused in the contract's words, as a number out of bounds is.
    nonRefundableDiscountBps:
      offersNonRefundable &&
      values.cancellationPolicy !== CancellationPolicy.NON_REFUNDABLE
        ? bpsOfPercent(values.nonRefundableDiscountBps)
        : null,
    pricing: {
      weekdays: Object.fromEntries(
        Object.entries(values.pricing.weekdays).map(([weekday, price]) => [
          weekday,
          price === undefined ? undefined : centsFromInput(price),
        ]),
      ),
      dates: values.pricing.dates.map(({ date, priceCents }) => ({
        date,
        priceCents: centsFromInput(priceCents),
      })),
    },
  }))
  .pipe(createListingSchema) satisfies z.ZodType<
  CreateListingInput,
  ListingFormValues
>;

/**
 * The boxes of a listing being edited, or empty ones for a new listing. A date price
 * before `earliest` cannot be saved, and the cached row this form is filled from can still
 * hold one that has passed since it was read — those are left off rather than handed back
 * to be refused.
 */
export function listingFormValues(
  listing: EditableListing | undefined,
  earliest: string,
): ListingFormValues {
  const discount = listing?.nonRefundableDiscountBps ?? null;

  return {
    title: listing?.title ?? "",
    description: listing?.description ?? "",
    city: listing?.city ?? "",
    country: listing?.country ?? "",
    address: addressBoxValues(listing?.address),
    pricePerNightCents:
      listing === undefined ? "" : inputOfCents(listing.pricePerNightCents),
    capacity: listing?.capacity,
    // A new listing starts on the database's own default.
    cancellationPolicy:
      listing?.cancellationPolicy ?? CancellationPolicy.FLEXIBLE,
    offersNonRefundable: discount !== null,
    nonRefundableDiscountBps: discount === null ? "" : percentOfBps(discount),
    // A new listing starts at the database's defaults; `CheckInFields` moves the zone to
    // the browser's own once it is known.
    timeZone: listing?.timeZone ?? DEFAULT_TIME_ZONE,
    checkInTime: listing?.checkInTime ?? NEW_LISTING_CHECK_IN_TIME,
    pricing: {
      weekdays: Object.fromEntries(
        Object.entries(listing?.pricing.weekdays ?? {}).map(
          ([weekday, price]) => [
            weekday,
            price === undefined ? undefined : inputOfCents(price),
          ],
        ),
      ),
      dates: (listing?.pricing.dates ?? [])
        .filter(({ date }) => date >= earliest)
        .map(({ date, priceCents }) => ({
          date,
          priceCents: inputOfCents(priceCents),
        })),
    },
  };
}

/** The address as the boxes hold it: a coordinate not typed yet is `undefined`. */
type AddressDraft = Omit<ListingAddress, "latitude" | "longitude"> & {
  latitude: number | undefined;
  longitude: number | undefined;
};

/**
 * The boxes onto the contract. An empty street is the contract's `ADDRESS_REQUIRED` under
 * its box; an optional part left empty is left out, since the contract refuses one sent
 * empty. The text is trimmed the way the contract trims it, so `sameAddress` compares what
 * would be stored.
 */
export function addressFromBoxes(
  boxes: ListingFormValues["address"],
): AddressDraft {
  return {
    addressLine1: boxes.addressLine1.trim(),
    addressLine2: boxes.addressLine2.trim() || undefined,
    postalCode: boxes.postalCode.trim() || undefined,
    district: boxes.district.trim() || undefined,
    latitude: coordinateOf(boxes.latitude),
    longitude: coordinateOf(boxes.longitude),
  };
}

/**
 * A coordinate as people type one: a decimal, with a point or a comma — `48,8566` is how
 * half the world writes it — and either side of the separator may be left bare (`48.`,
 * `.5`). Anything else — `0x10`, `1e1`, `Infinity`, a degree sign —
 * is `NaN`, which the contract refuses as a coordinate, rather than whatever `Number`
 * would make of it. An empty box is `undefined`, which the contract refuses as missing.
 */
export function coordinateOf(box: string): number | undefined {
  const text = box.trim();

  if (text === "") return undefined;

  return /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(text)
    ? Number(text.replace(",", "."))
    : Number.NaN;
}

// Keep even small coordinates in the decimal notation accepted by coordinateOf.
const coordinateFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumSignificantDigits: 21,
});

/** A coordinate as its box holds it — what a picked place or a moved pin writes there. */
export function coordinateText(coordinate: number): string {
  return coordinateFormat.format(coordinate);
}

export function addressBoxValues(
  address: ListingAddress | undefined,
): ListingFormValues["address"] {
  return {
    addressLine1: address?.addressLine1 ?? "",
    addressLine2: address?.addressLine2 ?? "",
    postalCode: address?.postalCode ?? "",
    district: address?.district ?? "",
    latitude: address === undefined ? "" : coordinateText(address.latitude),
    longitude: address === undefined ? "" : coordinateText(address.longitude),
  };
}

/** One percent, in the basis points the contract counts a discount in. */
const PERCENT_BPS = BASIS_POINTS / 100;

/** Basis points as the percentage the box shows — `1250` is `12.5`. */
export function percentOfBps(bps: number): string {
  return String(bps / PERCENT_BPS);
}

/**
 * A percentage as typed onto the contract's basis points. Rounded to the basis point, so a
 * `12.5` is `1250` rather than whatever binary noise `12.5 * 100` might carry; an empty box
 * is `NaN`, which the contract refuses.
 */
function bpsOfPercent(text: string): number {
  return text.trim() === ""
    ? Number.NaN
    : Math.round(Number(text) * PERCENT_BPS);
}
