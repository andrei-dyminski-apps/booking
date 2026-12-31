import { cache } from "react";
import {
  earliestToday,
  type ListingAvailability,
  type ListingDetail,
} from "@repo/contracts";
import { listingsApi } from "#shared/api";
import {
  availabilityTag,
  HOLD_SWEEP_REVALIDATE,
  listingTag,
  PHOTOS_READY_REVALIDATE,
} from "#shared/config";
import { addDays, isRecordId, orNull } from "#shared/lib";
import { WINDOW_DAYS } from "../lib/months";

/**
 * The listing's row and its photos, from the Data Cache under its own tag. The writes that
 * name the tag are nearly all of its invalidation; the lifetime beside it is for a photo
 * that became ready with nobody on the form to say so.
 */
function readListing(id: string): Promise<ListingDetail> {
  return listingsApi.get(id, {
    next: { revalidate: PHOTOS_READY_REVALIDATE, tags: [listingTag(id)] },
  });
}

/**
 * The row alone, for the shared picture, by the segment of the address as it came. `null`
 * where there is no such listing: a `notFound()` takes the page's own document down with it.
 */
export async function findListing(id: string): Promise<ListingDetail | null> {
  return isRecordId(id) ? orNull(readListing(id)) : null;
}

/**
 * What the page draws, or `null` where either read says there is no such listing.
 *
 * Both reads are public, cached under their own URL and tagged separately, because the
 * writes that change them are different: editing a listing does not change who has booked
 * it, and booking it does not touch the row. The availability carries a lifetime as well —
 * a hold lapses on a timer rather than on a mutation. No session goes with either, and
 * none may: attached to a cached request it would be handed to whoever asks for the same
 * URL next.
 *
 * One answer for the page and its metadata within a render (`cache`). A cached row can
 * outlive its listing while the availability is already a `404`, and metadata that asked
 * for the row alone would then describe the listing over a page that says it is not there.
 */
export const findStay = cache(
  async (
    id: string,
  ): Promise<{
    listing: ListingDetail;
    availability: ListingAvailability;
  } | null> => {
    if (!isRecordId(id)) return null;

    const from = earliestToday();
    const found = await orNull(
      Promise.all([
        readListing(id),
        listingsApi.availability(
          id,
          { from, to: addDays(from, WINDOW_DAYS) },
          {
            next: {
              revalidate: HOLD_SWEEP_REVALIDATE,
              tags: [availabilityTag(id)],
            },
          },
        ),
      ]),
    );

    return found && { listing: found[0], availability: found[1] };
  },
);
