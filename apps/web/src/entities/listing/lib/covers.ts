import type { Listing } from "@repo/contracts";

/**
 * The end of a cover's `sizes`: a card as wide as a phone's window less its padding. A dense
 * phone is told two thirds of that, or it would take the 1600 file for want of a few pixels
 * in the 960 one, more than twice the bytes for a picture seen in passing. A window under
 * 22.5rem is told the truth: 960 is enough for it, and two thirds could bring it to 480.
 */
export const PHONE_COVER_SIZES =
  "(min-width: 22.5rem) and (min-resolution: 2.25dppx) calc((100vw - 2rem) * 2 / 3), calc(100vw - 2rem)";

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
