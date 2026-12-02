import type { EditableListing } from "@repo/contracts";
import { listingsApi } from "#shared/api";
import { orNotFound } from "#shared/lib";

/**
 * The row this screen edits, with its private check-in address, or nothing.
 *
 * `GET /listings/:id/edit` answers a row of somebody else's `404`, the same as one that
 * does not exist, so this section of the owner's own never draws a form for a listing the
 * `PATCH` behind it would refuse. That is the screen's answer; the rule that matters still
 * lives in `ListingService`, which compares the owner on every write.
 *
 * Not cached: the address makes the answer personal, so it is `no-store` on both sides —
 * which also keeps an author from editing a stale copy of their own row.
 */
export function ownListing(id: string): Promise<EditableListing> {
  return orNotFound(listingsApi.editable(id));
}
