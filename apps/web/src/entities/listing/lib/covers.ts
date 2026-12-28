import type { Listing } from "@repo/contracts";

/**
 * How each card of a list shows its cover. All of them do or none does: one photo among
 * them is enough for every card to keep the box, and with no photo at all — a deployment
 * with no bucket — the cards are what they are without one. The first is the picture the
 * screen opens on.
 */
export function coversOf(
  listings: readonly Pick<Listing, "cover">[],
  sizes: string,
): (index: number) => { sizes: string; priority: boolean } | undefined {
  const shown = listings.some(({ cover }) => cover !== null);

  return (index) => (shown ? { sizes, priority: index === 0 } : undefined);
}
