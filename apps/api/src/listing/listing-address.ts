import { listingAddressSchema, type ListingAddress } from "@repo/contracts";
import type { Prisma } from "../generated/prisma/client";

/**
 * The stored `listings.address` onto the contract. Nothing in the database holds the column
 * to its shape, so it is parsed on the way out, the way `toNotification` parses a notice's
 * `data`: a row the schema does not take is a write around the API, and it fails the read
 * rather than reaching a guest as somebody's idea of an address.
 *
 * A stay reads the same column with its city and country added, as
 * `bookingAddressSchema`, in `BookingRepository.findDetailWithListingOwner`.
 */
export function readListingAddress(stored: Prisma.JsonValue): ListingAddress {
  return listingAddressSchema.parse(stored);
}
