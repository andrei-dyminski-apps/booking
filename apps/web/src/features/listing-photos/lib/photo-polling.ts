import type { ListingPhoto } from "@repo/contracts";

/** What the card waits to hear of: a photo being prepared, or one uploaded elsewhere. */
export type Awaited = "preparing" | "uploading";

/**
 * What of these photos changes without this tab's doing, `null` when nothing does. A photo
 * still `PENDING` is this tab's own upload (`ownIds`), which reports by itself, or somebody
 * else's: another tab's, or this one's from before the card was left and opened again.
 */
export function awaitedOf(
  photos: readonly ListingPhoto[],
  ownIds: ReadonlySet<string | null>,
): Awaited | null {
  if (photos.some(({ status }) => status === "PROCESSING")) return "preparing";

  return photos.some(
    ({ id, status }) => status === "PENDING" && !ownIds.has(id),
  )
    ? "uploading"
    : null;
}

/**
 * How long to wait before reading the photos again, by how long it has been. The stream
 * reports most of those being prepared within a second or two, but to the listing's host
 * alone — an admin adding a photo hears nothing — and not one whose event was lost. One not
 * ready after a minute waits for a bucket that is away, and one uploaded elsewhere may have
 * been given up, so a tab left open must not ask for either as often.
 */
export function pollDelay(awaited: Awaited, waitedMs: number): number {
  return awaited === "preparing" && waitedMs < 60_000 ? 3_000 : 30_000;
}
