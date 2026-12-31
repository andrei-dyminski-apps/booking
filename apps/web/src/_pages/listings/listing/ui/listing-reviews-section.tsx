import type { ListingDetail } from "@repo/contracts";
import { Skeleton } from "@repo/ui/components/skeleton";
import { JsonLd } from "#shared/ui";
import { readListingReviews } from "../api/read-listing-reviews";
import { listingJsonLd } from "../lib/listing-json-ld";
import { ListingReviews } from "./listing-reviews";

/** How many reviews the listing's screen draws under the summary of all of them. */
const REVIEWS_SHOWN = 10;

/**
 * What guests said, and the structured data that states their rating. The page renders it
 * inside a `Suspense` boundary: the reviews are at the foot of the screen, and a slow read
 * of theirs must not hold back the listing, its calendar and the booking form.
 */
export const ListingReviewsSection = async ({
  listing,
  moderating,
}: {
  listing: ListingDetail;
  moderating: boolean;
}) => {
  const reviews = await readListingReviews(listing.id, REVIEWS_SHOWN);

  return (
    <>
      <JsonLd data={listingJsonLd(listing, reviews?.summary ?? null)} />
      <ListingReviews
        listingId={listing.id}
        page={reviews}
        moderating={moderating}
      />
    </>
  );
};

export const ListingReviewsSkeleton = () => (
  <div className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-semibold tracking-tight">Reviews</h2>
      <Skeleton className="h-5 w-48" />
    </div>
    <Skeleton className="h-24 w-full rounded-xl" />
  </div>
);
