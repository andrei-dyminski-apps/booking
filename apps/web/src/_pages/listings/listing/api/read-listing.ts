import type { ListingDetail } from "@repo/contracts";
import { listingsApi } from "#shared/api";
import { listingTag, PHOTOS_READY_REVALIDATE } from "#shared/config";

/**
 * The listing's row and its photos, from the Data Cache under its own tag. The writes that
 * name the tag are nearly all of its invalidation; the lifetime beside it is for a photo
 * that became ready with nobody on the form to say so.
 *
 * One function for the page and its metadata, so the two ask under the same URL and
 * options and the second read is the first one's cached answer.
 */
export function readListing(id: string): Promise<ListingDetail> {
  return listingsApi.get(id, {
    next: { revalidate: PHOTOS_READY_REVALIDATE, tags: [listingTag(id)] },
  });
}
