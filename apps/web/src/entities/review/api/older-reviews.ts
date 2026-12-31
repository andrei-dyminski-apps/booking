import { reviewPageSchema, type ReviewPage } from "@repo/contracts";
import { reviewsApi } from "#shared/api";

/**
 * What the reviews after the first batch need of the contract's schemas, in a module the
 * browser loads when it has such a batch to read (`ReviewFeed`). The transport and the
 * schemas bring zod, and a visitor who only opens a listing parses nothing.
 */

/** Whose reviews a feed lists: a listing's, public, or a guest's, scoped to the session. */
export type ReviewSubject = { kind: "listing" | "guest"; id: string };

const tailSchema = reviewPageSchema.pick({ items: true, nextCursor: true });

export function readOlderReviews(
  { kind, id }: ReviewSubject,
  cursor: string,
  signal: AbortSignal,
): Promise<ReviewPage> {
  const read = kind === "listing" ? reviewsApi.ofListing : reviewsApi.ofGuest;

  return read(
    id,
    { sort: "newest", limit: 20, cursor },
    { cache: "no-store" },
    signal,
  );
}

/** The batches a feed kept when the visitor left, or `undefined` for anything else. */
export function parseSavedReviews(snapshot: unknown) {
  return tailSchema.safeParse(snapshot).data;
}
