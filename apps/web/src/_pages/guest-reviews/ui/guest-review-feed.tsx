"use client";

import type { ReviewPage } from "@repo/contracts";
import { ReviewFeed } from "#entities/review";
import { DeleteReviewButton } from "#features/delete-review";

export const GuestReviewFeed = ({
  guestId,
  viewerId,
  cursor,
  page,
  moderating,
}: {
  guestId: string;
  viewerId: string;
  cursor: string | undefined;
  page: ReviewPage;
  moderating: boolean;
}) => (
  <ReviewFeed
    subject={{ kind: "guest", id: guestId }}
    historyKey={JSON.stringify(["guest-reviews", viewerId, guestId, cursor])}
    page={page}
    className="grid gap-3 *:grid lg:grid-cols-2"
    action={
      moderating
        ? (review, remove) => (
            <DeleteReviewButton
              reviewId={review.id}
              listingId={null}
              onRemoved={remove}
            />
          )
        : undefined
    }
  />
);
