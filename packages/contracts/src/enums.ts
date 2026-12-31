/**
 * The enums the browser needs as values before it needs any schema — `ROUTES` in
 * `apps/web` names a role and a status, and nearly every component of its shell reaches
 * `ROUTES`; the booking form names a rate and a policy. Derived from a schema with `.enum`, each of them made its file evaluate
 * `z.enum(...)` on import, and every page of the site downloaded zod for two string
 * constants. Kept here, in a file that imports nothing, the schemas are built from them
 * instead (`z.enum(Role)`), so there is still one list per enum.
 */

/** Kept in sync with the `Role` enum of the Prisma schema; `RolesGuard` in `apps/api` is what enforces it. */
export const Role = {
  USER: "USER",
  ADMIN: "ADMIN",
} as const;

export type Role = (typeof Role)[keyof typeof Role];

/** The capacity in which someone takes part in a scenario. */
export const ActorKind = {
  GUEST: "guest",
  HOST: "host",
  ADMIN: "admin",
} as const;

export type ActorKind = (typeof ActorKind)[keyof typeof ActorKind];

/**
 * Open until a person has sent the money back some other way and said how; resolved after,
 * kept as the record of it.
 */
export const RefundFailureStatus = {
  OPEN: "OPEN",
  RESOLVED: "RESOLVED",
} as const;

export type RefundFailureStatus =
  (typeof RefundFailureStatus)[keyof typeof RefundFailureStatus];

/** How far a listing's photo is on its way to a visitor — `listingPhotoSchema` says what each means. */
export const PhotoStatus = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  READY: "READY",
  FAILED: "FAILED",
} as const;

export type PhotoStatus = (typeof PhotoStatus)[keyof typeof PhotoStatus];

/**
 * Why nothing could be made of an uploaded photo, for the form to put into words:
 * the bytes are not a JPEG, PNG or WebP picture; the picture holds more than
 * `MAX_PHOTO_PIXELS`, or unpacks into more memory than one of that many should; no file was
 * at the address it was to be uploaded to; or preparing it kept failing on our side.
 */
export const PhotoFailure = {
  NOT_A_PICTURE: "NOT_A_PICTURE",
  TOO_MANY_PIXELS: "TOO_MANY_PIXELS",
  UPLOAD_MISSING: "UPLOAD_MISSING",
  PROCESSING_FAILED: "PROCESSING_FAILED",
} as const;

export type PhotoFailure = (typeof PhotoFailure)[keyof typeof PhotoFailure];

/**
 * The lifecycle of a stay, mirrored by the `BookingStatus` enum of the Prisma schema.
 * `PENDING_PAYMENT` is a hold — the slot is taken while the guest pays, and `expiresAt`
 * is when the hold lapses. `CONFIRMED` is a paid stay (phase 6). `CANCELLED` and
 * `EXPIRED` are terminal and free the slot: only the first two are "active", which is the
 * set the overlap rule and the database `EXCLUDE` constraint act on.
 */
export const BookingStatus = {
  PENDING_PAYMENT: "PENDING_PAYMENT",
  CONFIRMED: "CONFIRMED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
} as const;

export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

/**
 * The rates a stay can be booked at, mirrored by nothing in the database: a rate is a choice
 * made once, when the hold is taken, and what it decides is stored in its own terms — the
 * discount in `discount_cents` and the policy in `cancellation_policy`. `NON_REFUNDABLE` is
 * offered only by a listing with a `nonRefundableDiscountBps`.
 */
export const BookingRate = {
  STANDARD: "STANDARD",
  NON_REFUNDABLE: "NON_REFUNDABLE",
} as const;

export type BookingRate = (typeof BookingRate)[keyof typeof BookingRate];

/**
 * How much a guest's cancellation of a paid stay gives back, and until when — chosen by the
 * host per listing and copied onto every booking when the hold is taken, so a later change
 * of the listing's policy does not restate a stay already taken. Mirrored by the
 * `CancellationPolicy` enum of the Prisma schema; the terms of each are
 * `CANCELLATION_TERMS`.
 *
 * `FLEXIBLE` is the rule the whole site ran on before policies existed, and every listing
 * and booking from before them carries it.
 */
export const CancellationPolicy = {
  FLEXIBLE: "FLEXIBLE",
  MODERATE: "MODERATE",
  LIMITED: "LIMITED",
  FIRM: "FIRM",
  NON_REFUNDABLE: "NON_REFUNDABLE",
} as const;

export type CancellationPolicy =
  (typeof CancellationPolicy)[keyof typeof CancellationPolicy];

/**
 * The days of the week a price can be set for, Monday first — the order a calendar here
 * draws them in.
 */
export const WEEKDAYS = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const;
