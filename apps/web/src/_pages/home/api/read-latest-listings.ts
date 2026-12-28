import { unstable_rethrow } from "next/navigation";
import { captureException } from "@sentry/nextjs";
import type { Listing } from "@repo/contracts";
import {
  ApiResponseError,
  ApiUnreachableError,
  listingsApi,
} from "#shared/api";
import { CATALOGUE_TAG, HOLD_SWEEP_REVALIDATE } from "#shared/config";

/** One row on a wide screen: a taste of the catalogue, not a second one. */
export const LATEST_COUNT = 3;

/**
 * The listings published last, cached and tagged as a page of the catalogue is, so a new
 * or an edited one shows here when it shows there. When they cannot be read the section is
 * left out: the rest of the home page needs none of it. An API that refuses or cannot be
 * reached is an outage; anything else is a broken answer — this site released ahead of the
 * API, say — and is reported, since no error page will show it.
 */
export async function readLatestListings(): Promise<Listing[]> {
  try {
    const { items } = await listingsApi.page(
      { sort: "newest", limit: LATEST_COUNT },
      { next: { revalidate: HOLD_SWEEP_REVALIDATE, tags: [CATALOGUE_TAG] } },
    );

    return items;
  } catch (error) {
    // What Next.js throws to steer the render is not a failure to swallow.
    unstable_rethrow(error);

    if (
      !(error instanceof ApiResponseError) &&
      !(error instanceof ApiUnreachableError)
    ) {
      captureException(error);
    }

    return [];
  }
}
