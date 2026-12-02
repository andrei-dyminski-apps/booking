/**
 * A save that would leave a listing under the `NON_REFUNDABLE` policy and offering a
 * non-refundable rate at once — `listings_rate_beside_refundable_policy`, translated. Only
 * a `PATCH` naming one half reaches it: a body naming both is the contract's to refuse.
 */
export class RateUnderNonRefundablePolicyError extends Error {
  constructor(listingId: string) {
    super(
      `Listing ${listingId} would offer a non-refundable rate under a non-refundable policy`,
    );
    this.name = "RateUnderNonRefundablePolicyError";
  }
}

/**
 * The account behind the token is gone or erased: `JwtStrategy` reads no database, so an
 * access token outlives an erasure by up to `JWT_ACCESS_TTL`, and a listing it published
 * would be an offer nobody stands behind. Read under a lock the erasure has to wait for.
 */
export class OwnerNotFoundError extends Error {
  constructor(ownerId: string) {
    super(`User ${ownerId} not found`);
    this.name = "OwnerNotFoundError";
  }
}

export class ListingAddressConfirmationRequiredError extends Error {
  constructor(listingId: string) {
    super(
      `Listing ${listingId} needs an explicit address when its city or country changes`,
    );
    this.name = "ListingAddressConfirmationRequiredError";
  }
}

export class ListingChangedError extends Error {
  constructor(listingId: string) {
    super(
      `Listing ${listingId} was saved since the version the update was made against`,
    );
    this.name = "ListingChangedError";
  }
}

/**
 * What a booking's lock on the listing's location refused: moving a listing ever booked to
 * another city or country, or — while a guest is still to arrive — the street address
 * changed by somebody other than an admin.
 */
export type LocationLockReason = "place" | "address";

export class ListingLocationLockedError extends Error {
  constructor(
    listingId: string,
    readonly reason: LocationLockReason,
  ) {
    super(
      `Listing ${listingId} has its location locked by a booking (${reason})`,
    );
    this.name = "ListingLocationLockedError";
  }
}
