import type { EditableListing } from "@repo/contracts";
import { listingsApi } from "#shared/api";
import { orNotFound } from "#shared/lib";

/**
 * The row this screen edits, whoever owns it, with its private check-in address. The same
 * read as the owner's screen (`own-listing.ts`): the API answers an admin every listing,
 * which is `ownsOrIsAdmin` written from its side.
 *
 * Not cached: the address is private, so the answer is personal and `no-store` on both
 * sides — and a fresh read is also what keeps the admin from editing a stale copy.
 */
export function anyListing(id: string): Promise<EditableListing> {
  return orNotFound(listingsApi.editable(id));
}
