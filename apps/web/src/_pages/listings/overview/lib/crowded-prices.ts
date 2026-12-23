/** The height of a `PriceLabel`: a line of `text-xs`, its padding and its border. */
const LABEL_HEIGHT = 26;

/** Its padding and border across, and a width no character of a price exceeds. */
const LABEL_SIDES = 18;
const CHARACTER_WIDTH = 8;

/** A price over the static map: its label is centred on `x` and stands on `y`. */
type PlacedPrice = { id: string; price: string; x: number; y: number };

/**
 * The prices whose labels would cover, or be covered by, one placed before them: what is
 * left of either is too small a target to hit (WCAG 2.5.8 asks for 24 px). The first of
 * the page's order keeps its place, so more results never crowd out an earlier price. The
 * server works this out too, so a label's width is an upper estimate, not a measurement.
 */
export function crowdedPrices(prices: PlacedPrice[]): ReadonlySet<string> {
  const crowded = new Set<string>();
  const clear: PlacedPrice[] = [];

  for (const price of prices) {
    if (clear.some((other) => overlap(price, other))) crowded.add(price.id);
    else clear.push(price);
  }

  return crowded;
}

function overlap(a: PlacedPrice, b: PlacedPrice): boolean {
  return (
    Math.abs(a.x - b.x) < (labelWidth(a) + labelWidth(b)) / 2 &&
    Math.abs(a.y - b.y) < LABEL_HEIGHT
  );
}

function labelWidth({ price }: PlacedPrice): number {
  return price.length * CHARACTER_WIDTH + LABEL_SIDES;
}
