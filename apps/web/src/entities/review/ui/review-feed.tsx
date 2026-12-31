"use client";

import type { ReactNode } from "react";
import type { Review, ReviewPage } from "@repo/contracts";
import { loadInTime, useCursorFeed } from "#shared/lib";
import { LoadMore } from "#shared/ui";
import type { ReviewSubject } from "../api/older-reviews";
import { ReviewCard } from "./review-card";

let olderReviews: typeof import("../api/older-reviews") | null = null;

// Loaded with the first batch to read rather than with the page: see `older-reviews.ts`.
async function loadOlderReviews() {
  return (olderReviews ??= await import("../api/older-reviews"));
}

export const ReviewFeed = ({
  subject,
  page,
  historyKey,
  className,
  action,
}: {
  subject: ReviewSubject;
  page: ReviewPage;
  historyKey: string;
  className: string;
  action?: (review: Review, remove: () => void) => ReactNode;
}) => {
  const feed = useCursorFeed({
    key: historyKey,
    first: page,
    read: async (cursor, signal) => {
      const { readOlderReviews } = await loadInTime(loadOlderReviews);

      return readOlderReviews(subject, cursor, signal);
    },
    // Saved batches live in this document's memory (`useListHistory`), so the module that
    // read them is here already whenever there are any.
    parse: (snapshot) => olderReviews?.parseSavedReviews(snapshot),
  });

  return (
    <>
      {feed.items.length > 0 && (
        <ul role="list" className={className}>
          {feed.items.map((review) => (
            <li key={review.id}>
              <ReviewCard
                review={review}
                action={action?.(review, () => {
                  feed.changeLoadedItems((items) =>
                    items.filter(({ id }) => id !== review.id),
                  );
                })}
              />
            </li>
          ))}
        </ul>
      )}
      <LoadMore
        label="Show more reviews"
        failure="More reviews could not be loaded. Try again."
        status={feed.status}
        added={feed.added}
        available={feed.nextCursor !== null}
        onLoad={() => void feed.loadMore()}
      />
    </>
  );
};
