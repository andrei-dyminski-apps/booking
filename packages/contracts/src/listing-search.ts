/**
 * What the catalogue's screen needs of its search as values, in a file that imports nothing:
 * the filter form, the map and every link of the catalogue read it, and the page does not
 * download zod for that. The schemas are in `listing.ts`.
 */

/**
 * The shortest city the catalogue searches for. It is matched as a part of the column, and
 * three characters are exactly one trigram — the unit of `listings_city_trgm_idx`, so a
 * shorter search could not use the index at all. The same floor as `LOOKUP_MIN_LENGTH`,
 * which is not imported from `lookup.ts`: that module holds schemas.
 */
export const CITY_SEARCH_MIN_LENGTH = 3;

/**
 * A box on the map, in degrees: the catalogue's `bounds`, as the map on its screen reports
 * the area in view. `west > east` is not a mistake but a box across the antimeridian — a
 * map of the Pacific — and every reader of the box has to take it in two halves.
 */
export type MapBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

/**
 * How many decimals of a degree a box keeps in a URL: five is about a metre, finer than any
 * map on a screen can tell apart, so one box has one address however the map reported it.
 */
const MAP_BOUNDS_DECIMALS = 5;

function roundDegrees(value: number, direction: "nearest" | "down" | "up") {
  const nearest = Number(value.toFixed(MAP_BOUNDS_DECIMALS));
  const step = 10 ** -MAP_BOUNDS_DECIMALS;

  if (direction === "down" && nearest > value) {
    return Number((nearest - step).toFixed(MAP_BOUNDS_DECIMALS));
  }
  if (direction === "up" && nearest < value) {
    return Number((nearest + step).toFixed(MAP_BOUNDS_DECIMALS));
  }
  return nearest;
}

/**
 * A box as the catalogue's `bounds` parameter carries it — `south,west,north,east`, each
 * rounded to `MAP_BOUNDS_DECIMALS`. The one spelling both the frontend's links and its call
 * to the API write, so the canonical address of a box and the question put to the API agree.
 * A box from the map can round outward to keep every point in view inside the search.
 */
export function mapBoundsParam(
  { south, west, north, east }: MapBounds,
  rounding: "nearest" | "outward" = "nearest",
): string {
  const lower = rounding === "outward" ? "down" : "nearest";
  const upper = rounding === "outward" ? "up" : "nearest";
  let roundedWest = roundDegrees(west, lower);
  let roundedEast = roundDegrees(east, upper);

  // When rounding closes or overlaps the gap, the wrapped box covers every longitude.
  if (west > east && roundedWest <= roundedEast) {
    roundedWest = -180;
    roundedEast = 180;
  }

  return [
    roundDegrees(south, lower),
    roundedWest,
    roundDegrees(north, upper),
    roundedEast,
  ].join(",");
}
