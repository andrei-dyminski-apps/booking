"use client";

import type { ReviewPage } from "@repo/contracts";
import { ReviewFeed, ReviewSummary } from "#entities/review";
import { DeleteReviewButton } from "#features/delete-review";
import { reviewsHistoryKey } from "../lib/reviews-history-key";

/** The first batch and summary arrive with the listing. Guests can read older reviews here. */
export const ListingReviews = ({
  listingId,
  page,
  moderating,
}: {
  listingId: string;
  page: ReviewPage | null;
  moderating: boolean;
}) =>
  page === null ? (
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-semibold tracking-tight">Reviews</h2>
      <p className="text-sm text-muted-foreground">
        The reviews could not be loaded right now.
      </p>
    </div>
  ) : (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Reviews</h2>
        <ReviewSummary summary={page.summary} />
      </div>

      <ReviewFeed
        subject={{ kind: "listing", id: listingId }}
        historyKey={reviewsHistoryKey(listingId)}
        page={page}
        className="flex flex-col gap-3"
        action={
          moderating
            ? (review, remove) => (
                <DeleteReviewButton
                  reviewId={review.id}
                  listingId={listingId}
                  onRemoved={remove}
                />
              )
            : undefined
        }
      />
    </div>
  );
