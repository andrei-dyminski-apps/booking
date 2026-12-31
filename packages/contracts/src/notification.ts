import { z } from "zod";
import { cancellerSchema, stayPartySchema } from "./booking.js";
import { reviewKindSchema, reviewSchema } from "./review.js";
import { CURRENCY } from "./currency.js";
import { centsSchema, currencySchema } from "./money.js";
import { NO_CENTS } from "./cents.js";
import { PAGING } from "./query.js";

/**
 * What happened, from the point of view of the person told about it. Each kind names the
 * event rather than the screen it leads to: the frontend decides the wording and the link,
 * the API only states the fact — so a second language, or a second client, changes nothing
 * here.
 *
 * - `BOOKING_REQUESTED` — a guest took a hold on one of the recipient's listings.
 * - `BOOKING_CANCELLED` — a stay the recipient is one side of was cancelled by the other
 *   side or by an admin; `recipient` says which side they are, `cancelledBy` who did it and
 *   `reason` why, when they said.
 * - `BOOKING_EXPIRED` — a hold the recipient is one side of lapsed unpaid and let its
 *   nights go; nobody did it, so both sides hear, and `recipient` says which one this is.
 * - `STAY_ENDED_EARLY` — a stay the recipient is one side of was ended before its check-out
 *   by its guest or an admin; `checkOut` is the day it now ends, and the nights after it are
 *   on offer again. `to` is the check-out it was booked to.
 * - `BOOKING_ADDRESS_CORRECTED` — the check-in address of a confirmed stay the recipient
 *   is the guest of was corrected; the stay's page reads the address as it is now.
 * - `LISTING_ADDRESS_CORRECTED` — somebody other than the recipient (an admin) changed the
 *   check-in address of the recipient's listing.
 * - `BOOKING_CONFIRMED` — a hold the recipient is one side of was paid and is now a stay;
 *   the payment provider said so rather than either of them, so both sides hear.
 * - `PAYMENT_REFUNDED` — money the guest paid went back to them without a cancellation of
 *   theirs saying so: the payment arrived for a hold that no longer held its nights (it
 *   lapsed or was cancelled while the payment was on its way), or part of a stay was
 *   refunded from the payment provider's dashboard.
 * - `PAYMENT_DISPUTED` — the guest of a stay at the recipient's listing disputed the payment
 *   with their bank; the host's payout for it waits until the dispute is decided.
 * - `PAYOUT_SENT` — the recipient's share of a stay at their listing was transferred to
 *   their payout account; `amountCents` is what was sent.
 * - `REFUND_FAILED` — told to every admin: a refund the guest's bank could not take came back
 *   to the platform's balance. The money is still the guest's and nothing re-sends it on its
 *   own; the API keeps the failure on record (`refund_failures`) until a person sends the
 *   money back some other way and records how (`POST /refund-failures/:id/resolve`).
 * - `PAYMENT_EVENT_FAILED` — told to every admin: the worker gave up on a delivery of the
 *   payment provider after failing it again and again, and set it aside. What it would have
 *   done — a confirmation, a refund recorded, a payout taken back — waits for a person.
 * - `CANCELLATION_REFUND_FAILED` — told to every admin: the refund a cancellation or an
 *   early end owes (`refund_owed_cents`, sent by one job under one key) kept failing and was
 *   set aside; the guest's money waits for a person to send it. Named for the cancellation,
 *   which was the only debt when it was written; renaming it would be a migration of the
 *   enum and of every notice stored under it.
 * - `PAYOUT_FAILED` — told to every admin: the host's transfer for a stay kept failing and
 *   was set aside; the host's share waits for a person.
 * - `PAYOUT_SHORTFALL` — told to every admin: a host's payout found a transfer Stripe already
 *   held for less than the payout had reserved, recorded it as it was, and nothing sends the
 *   difference — a person has to.
 * - `HOST_CANCELLATION_FEE` — the recipient cancelled a paid stay at their listing as its
 *   host, and owes the fee it costs; it is withheld from their next payouts.
 * - `HOST_CANCELLATIONS_THRESHOLD` — told to every admin: a host has cancelled
 *   `HOST_CANCELLATIONS_THRESHOLD` paid stays or more within a year, not counting the ones
 *   whose fee an admin waived.
 * - `REVIEW_RECEIVED` — the other side of a finished stay reviewed the recipient: a guest
 *   reviewed their listing (`kind: LISTING`) or a host reviewed them (`kind: GUEST`).
 * - `WAITLIST_AVAILABLE` — nights the recipient was waiting for came free. Nothing is held
 *   for them: everybody waiting for those nights hears at once, and the first to book
 *   takes them.
 *
 * A new kind is a new member of the union below and nothing else on this side: the API
 * stores `data` as it is given, and every switch over `type` on the frontend is exhaustive,
 * so a kind nobody words stops compiling there.
 */
export const notificationTypeSchema = z.enum([
  "BOOKING_REQUESTED",
  "BOOKING_CANCELLED",
  "BOOKING_EXPIRED",
  "BOOKING_CONFIRMED",
  "BOOKING_ADDRESS_CORRECTED",
  "LISTING_ADDRESS_CORRECTED",
  "STAY_ENDED_EARLY",
  "PAYMENT_REFUNDED",
  "PAYMENT_DISPUTED",
  "PAYOUT_SENT",
  "REFUND_FAILED",
  "PAYMENT_EVENT_FAILED",
  "CANCELLATION_REFUND_FAILED",
  "PAYOUT_FAILED",
  "PAYOUT_SHORTFALL",
  "HOST_CANCELLATION_FEE",
  "HOST_CANCELLATIONS_THRESHOLD",
  "REVIEW_RECEIVED",
  "WAITLIST_AVAILABLE",
]);

export const NotificationType = notificationTypeSchema.enum;

/**
 * The stay a booking notice is about, copied at the moment it happened. A copy rather than
 * a reference resolved on read: a listing can be retired and renamed afterwards, and what
 * the recipient was told about is what the listing was called then.
 */
export const stayNoticeSchema = z.object({
  bookingId: z.uuid(),
  listingId: z.uuid(),
  listingTitle: z.string(),
  from: z.iso.date(),
  to: z.iso.date(),
});

const bookingRequestedSchema = z.object({
  type: z.literal(NotificationType.BOOKING_REQUESTED),
  data: stayNoticeSchema,
});

const bookingExpiredSchema = z.object({
  type: z.literal(NotificationType.BOOKING_EXPIRED),
  data: stayNoticeSchema.extend({ recipient: stayPartySchema }),
});

const bookingConfirmedSchema = z.object({
  type: z.literal(NotificationType.BOOKING_CONFIRMED),
  data: stayNoticeSchema.extend({ recipient: stayPartySchema }),
});

const bookingAddressCorrectedSchema = z.object({
  type: z.literal(NotificationType.BOOKING_ADDRESS_CORRECTED),
  data: stayNoticeSchema,
});

const listingAddressCorrectedSchema = z.object({
  type: z.literal(NotificationType.LISTING_ADDRESS_CORRECTED),
  data: z.object({
    listingId: z.uuid(),
    listingTitle: z.string(),
    retired: z.boolean().optional(),
  }),
});

/**
 * The currency an amount of a notice is cents of — the stay's, copied with the amount like
 * the rest of the notice. Defaulted on read, because the notices written before it was
 * recorded carry none and every one of them was in `CURRENCY`.
 */
const noticeCurrencySchema = currencySchema.default(CURRENCY);

/**
 * `refundCents` is what the cancellation gives back to the guest — `0` for a paid stay
 * cancelled after its refund windows closed — or `null` when there is nothing to say: a
 * hold that was never paid, a stay whose money had gone back before it was cancelled, a
 * notice written before the amount was recorded. `cancelledBy` and `reason` are `null` on the
 * notices written before either was recorded.
 */
const bookingCancelledSchema = z.object({
  type: z.literal(NotificationType.BOOKING_CANCELLED),
  data: stayNoticeSchema.extend({
    recipient: stayPartySchema,
    refundCents: centsSchema.nullable().default(null),
    currency: noticeCurrencySchema,
    cancelledBy: cancellerSchema.nullable().default(null),
    reason: z.string().nullable().default(null),
  }),
});

/**
 * `refundCents` is what the unused nights give back — `0` under a policy that keeps them —
 * or `null` when there is no money to speak of: a stay nobody paid for, one whose dispute was
 * lost, one refunded in full already. `endedBy` is the guest or an admin; a host cannot end
 * a stay early.
 */
const stayEndedEarlySchema = z.object({
  type: z.literal(NotificationType.STAY_ENDED_EARLY),
  data: stayNoticeSchema.extend({
    recipient: stayPartySchema,
    checkOut: z.iso.date(),
    endedBy: cancellerSchema,
    refundCents: centsSchema.nullable(),
    currency: noticeCurrencySchema,
  }),
});

/** Only the guest paid, so only the guest is told; `amountCents` is what went back. */
const paymentRefundedSchema = z.object({
  type: z.literal(NotificationType.PAYMENT_REFUNDED),
  data: stayNoticeSchema.extend({
    amountCents: centsSchema,
    currency: noticeCurrencySchema,
  }),
});

/** Only the host's money waits on a dispute, so only the host is told. */
const paymentDisputedSchema = z.object({
  type: z.literal(NotificationType.PAYMENT_DISPUTED),
  data: stayNoticeSchema,
});

/**
 * `amountCents` is the host's share as it was transferred, the platform's fee already off;
 * `withheldCents` what was kept back of it towards the fees of the host's cancellations
 * (`0` on the notices written before anything could be).
 */
const payoutSentSchema = z.object({
  type: z.literal(NotificationType.PAYOUT_SENT),
  data: stayNoticeSchema.extend({
    amountCents: centsSchema,
    withheldCents: centsSchema.default(NO_CENTS),
    currency: noticeCurrencySchema,
  }),
});

/**
 * What an admin needs to send the money back some other way: the provider's ids, the amount
 * and the bank's reason. `bookingId` is `null` for a payment no stay of this site names any more.
 */
const refundFailedSchema = z.object({
  type: z.literal(NotificationType.REFUND_FAILED),
  data: z.object({
    refundId: z.string(),
    paymentId: z.string(),
    bookingId: z.uuid().nullable(),
    amountCents: centsSchema,
    currency: noticeCurrencySchema,
    reason: z.string().nullable(),
  }),
});

/** The provider's event, by its id and type, and the last error it failed with. */
const paymentEventFailedSchema = z.object({
  type: z.literal(NotificationType.PAYMENT_EVENT_FAILED),
  data: z.object({
    eventId: z.string(),
    eventType: z.string(),
    error: z.string(),
  }),
});

/** The stay whose money is stuck, and the last error it failed with. */
const stuckMoneySchema = z.object({
  bookingId: z.uuid(),
  error: z.string(),
});

const cancellationRefundFailedSchema = z.object({
  type: z.literal(NotificationType.CANCELLATION_REFUND_FAILED),
  data: stuckMoneySchema,
});

const payoutFailedSchema = z.object({
  type: z.literal(NotificationType.PAYOUT_FAILED),
  data: stuckMoneySchema,
});

/**
 * The stay whose payout found a transfer for less than it reserved: what was reserved, what
 * the transfer holds, and the currency of both. The difference is what the host is still owed.
 */
const payoutShortfallSchema = z.object({
  type: z.literal(NotificationType.PAYOUT_SHORTFALL),
  data: z.object({
    bookingId: z.uuid(),
    reservedCents: centsSchema,
    sentCents: centsSchema,
    currency: noticeCurrencySchema,
  }),
});

/** The stay the host cancelled, and the fee it costs them. */
const hostCancellationFeeSchema = z.object({
  type: z.literal(NotificationType.HOST_CANCELLATION_FEE),
  data: stayNoticeSchema.extend({
    feeId: z.uuid(),
    amountCents: centsSchema,
    currency: noticeCurrencySchema,
  }),
});

/**
 * The host, and how many paid stays they cancelled within the window — the cancellations
 * whose fee an admin waived not counted.
 */
const hostCancellationsThresholdSchema = z.object({
  type: z.literal(NotificationType.HOST_CANCELLATIONS_THRESHOLD),
  data: z.object({
    hostId: z.uuid(),
    hostName: z.string(),
    cancellations: z.int().min(1),
  }),
});

const reviewReceivedSchema = z.object({
  type: z.literal(NotificationType.REVIEW_RECEIVED),
  data: z.object({
    reviewId: z.uuid(),
    bookingId: z.uuid(),
    kind: reviewKindSchema,
    listingId: z.uuid(),
    listingTitle: z.string(),
    /** The guest of the stay — whose page the hosts' reviews live on. */
    guestId: z.uuid(),
    rating: reviewSchema.shape.rating,
  }),
});

/**
 * The nights a waitlist entry asked for, copied the way a stay is. No booking to name: the
 * nights belong to nobody yet, which is the news.
 */
const waitlistAvailableSchema = z.object({
  type: z.literal(NotificationType.WAITLIST_AVAILABLE),
  data: stayNoticeSchema.omit({ bookingId: true }),
});

/**
 * The type and its data as one value, which is what a writer hands the API and what the
 * column stores. Discriminated on `type`, so a reader that has checked the type has the
 * data of that type and no other.
 */
export const notificationContentSchema = z.discriminatedUnion("type", [
  bookingRequestedSchema,
  bookingCancelledSchema,
  bookingExpiredSchema,
  bookingConfirmedSchema,
  bookingAddressCorrectedSchema,
  listingAddressCorrectedSchema,
  stayEndedEarlySchema,
  paymentRefundedSchema,
  paymentDisputedSchema,
  payoutSentSchema,
  refundFailedSchema,
  paymentEventFailedSchema,
  cancellationRefundFailedSchema,
  payoutFailedSchema,
  payoutShortfallSchema,
  hostCancellationFeeSchema,
  hostCancellationsThresholdSchema,
  reviewReceivedSchema,
  waitlistAvailableSchema,
]);

/**
 * One notification as its recipient reads it. `readAt` is a moment rather than a flag for
 * the reason `blockedAt` is: when is the first thing anybody asks of a yes.
 */
const stored = {
  id: z.uuid(),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
};

export const notificationSchema = z.discriminatedUnion("type", [
  bookingRequestedSchema.extend(stored),
  bookingCancelledSchema.extend(stored),
  bookingExpiredSchema.extend(stored),
  bookingConfirmedSchema.extend(stored),
  bookingAddressCorrectedSchema.extend(stored),
  listingAddressCorrectedSchema.extend(stored),
  stayEndedEarlySchema.extend(stored),
  paymentRefundedSchema.extend(stored),
  paymentDisputedSchema.extend(stored),
  payoutSentSchema.extend(stored),
  refundFailedSchema.extend(stored),
  paymentEventFailedSchema.extend(stored),
  cancellationRefundFailedSchema.extend(stored),
  payoutFailedSchema.extend(stored),
  payoutShortfallSchema.extend(stored),
  hostCancellationFeeSchema.extend(stored),
  hostCancellationsThresholdSchema.extend(stored),
  reviewReceivedSchema.extend(stored),
  waitlistAvailableSchema.extend(stored),
]);

/**
 * Newest first and nothing else: a feed of what happened is read from the top, and an
 * ordering nobody asks for is one more index to keep. The cursor still carries the sort,
 * because the envelope every cursor of this API is written in does.
 */
export const notificationSortSchema = z.enum(["newest"]);

export const notificationQuerySchema = z.object({
  ...PAGING,
});

export const notificationPageSchema = z.object({
  items: z.array(notificationSchema),
  nextCursor: z.string().nullable(),
});

/**
 * When a count of the unread was taken, as a number that only grows: every count of one
 * account is taken under that account's lock, one after another, so a later count always
 * has a higher revision. The counts reach a browser by more than one road — the answer to
 * its own write, the event stream, another tab — and not necessarily in the order they
 * were taken. A client keeps the count with the highest revision it has seen and ignores
 * an older one arriving late.
 *
 * The unread threads are counted under the same lock and read the same clock, so one
 * revision orders every count an account has — this one and the event stream's
 * `unreadConversations` alike.
 */
export const unreadRevisionSchema = z.int().min(0);

/** How many are still unread — the number on the bell — and when that was counted. */
export const unreadCountSchema = z.object({
  unread: z.int().min(0),
  revision: unreadRevisionSchema,
});

export type NotificationType = z.infer<typeof notificationTypeSchema>;
export type StayNotice = z.infer<typeof stayNoticeSchema>;
export type NotificationContent = z.infer<typeof notificationContentSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type NotificationSort = z.infer<typeof notificationSortSchema>;
export type NotificationQuery = z.infer<typeof notificationQuerySchema>;
export type NotificationPage = z.infer<typeof notificationPageSchema>;
export type UnreadCount = z.infer<typeof unreadCountSchema>;
