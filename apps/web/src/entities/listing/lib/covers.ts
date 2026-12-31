import type { Listing } from "@repo/contracts";

/**
 * What a dense phone is told of a photo about as wide as its window: seven tenths of the
 * window less its padding. The truth would have it take the 1600 file for want of a few
 * pixels in the 960 one, more than twice the bytes for a picture seen in passing. The share
 * is bound on both sides: at two thirds a phone of 360 by 3 falls to the 672 file, and at
 * three quarters one of 384 by 3.75 is back at 1600. A window under 22.5rem is told the
 * truth: 960 is enough for it.
 */
export const DENSE_PHONE_SIZES =
  "(min-width: 22.5rem) and (min-resolution: 2.25dppx) calc((100vw - 2rem) * 0.7)";

/** The end of a cover's `sizes`: a card as wide as a phone's window less its padding. */
export const PHONE_COVER_SIZES = `${DENSE_PHONE_SIZES}, calc(100vw - 2rem)`;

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
