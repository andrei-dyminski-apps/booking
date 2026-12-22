"use client";

import type { ReactNode } from "react";
import {
  reviewPageSchema,
  type Review,
  type ReviewPage,
} from "@repo/contracts";
import { reviewsApi } from "#shared/api";
import { useCursorFeed } from "#shared/lib";
import { LoadMore } from "#shared/ui";
import { ReviewCard } from "./review-card";

const tailSchema = reviewPageSchema.pick({ items: true, nextCursor: true });

export const ReviewFeed = ({
  subject,
  page,
  historyKey,
  className,
  action,
}: {
  subject: { kind: "listing" | "guest"; id: string };
  page: ReviewPage;
  historyKey: string;
  className: string;
  action?: (review: Review, remove: () => void) => ReactNode;
}) => {
  const load =
    subject.kind === "listing" ? reviewsApi.ofListing : reviewsApi.ofGuest;
  const feed = useCursorFeed({
    key: historyKey,
    first: page,
    read: (cursor, signal) =>
      load(
        subject.id,
        { sort: "newest", limit: 20, cursor },
        { cache: "no-store" },
        signal,
      ),
    parse: (snapshot) => tailSchema.safeParse(snapshot).data,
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
