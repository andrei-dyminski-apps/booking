import { mapBoundsParam, type Listing, type MapBounds } from "@repo/contracts";

/**
 * The least a box around the listings spans, in degrees either way — about a kilometre and
 * a half. One listing, or several in one street, would otherwise be fitted at the deepest
 * zoom the map has, which shows a roof rather than where the place is.
 */
const MIN_HALF_SPAN = 0.015;

/**
 * A named area takes precedence. Without one, fit the points on the current page. The area
 * arrives parsed by the server, so the map's chunk carries no schema to read it again; its
 * key is the address's own spelling of it, which is what the view is compared against.
 */
export function cameraTarget(
  named: MapBounds | null,
  listings: Pick<Listing, "location">[],
) {
  if (named !== null) {
    return { bounds: named, padding: 0, key: mapBoundsParam(named) };
  }

  const bounds = boundsAround(listings);
  return {
    bounds,
    padding: 48,
    key: bounds === null ? "" : `listings:${mapBoundsParam(bounds)}`,
  };
}

/**
 * The box the map first shows when the address names none: around the public points of
 * the listings on the page, with room around points in the same neighbourhood. An empty
 * page leaves the camera with the whole world.
 */
export function boundsAround(
  listings: Pick<Listing, "location">[],
): MapBounds | null {
  const first = listings[0];
  if (first === undefined) return null;

  let south = first.location.latitude;
  let north = south;

  for (const { location } of listings) {
    south = Math.min(south, location.latitude);
    north = Math.max(north, location.latitude);
  }

  [south, north] = atLeastMinimum(south, north);
  const [west, east] = longitudeBounds(
    first.location.longitude,
    listings.map(({ location }) => location.longitude),
  );

  return {
    south: Math.max(south, -90),
    north: Math.min(north, 90),
    west,
    east,
  };
}

/** Exclude the largest gap between points to find the shortest arc that contains them. */
function longitudeBounds(
  fallback: number,
  longitudes: number[],
): [west: number, east: number] {
  longitudes.sort((a, b) => a - b);
  let west = longitudes[0] ?? fallback;
  let east = longitudes.at(-1) ?? fallback;
  let largestGap = 360 - (east - west);
  let previous = west;

  for (const longitude of longitudes) {
    const gap = longitude - previous;
    if (gap > largestGap) {
      largestGap = gap;
      west = longitude;
      east = previous;
    }
    previous = longitude;
  }

  const span = east - west + (east < west ? 360 : 0);
  if (span >= 2 * MIN_HALF_SPAN) return [west, east];

  const padding = MIN_HALF_SPAN - span / 2;
  const paddedWest = west - padding;
  const paddedEast = east + padding;

  return [
    paddedWest < -180 ? paddedWest + 360 : paddedWest,
    paddedEast > 180 ? paddedEast - 360 : paddedEast,
  ];
}

/**
 * How many cells of the area grid a 256 px tile is split into, either way: the map's area
 * is written in steps of 64 px at its zoom. Every address of an area is a page the frontend
 * asks the API for and caches apart, from its own address and inside the catalogue's
 * shared limit (`CATALOGUE_READS`), so a step of a metre would make each pan a fresh miss
 * nobody else ever hits. Panning less than a step writes nothing, and two visitors looking
 * at roughly the same place share an answer.
 */
const AREA_CELLS_PER_TILE = 4;

/** Web Mercator stops here, and so does any map Google draws. */
const MAX_MERCATOR_LATITUDE = 85.05112878;

function worldX(longitude: number): number {
  return (longitude + 180) / 360;
}

function longitudeOf(x: number): number {
  return x * 360 - 180;
}

/** Mercator's `y` across a world of 1, growing southwards as the map's pixels do. */
function worldY(latitude: number): number {
  const clamped = Math.max(
    -MAX_MERCATOR_LATITUDE,
    Math.min(MAX_MERCATOR_LATITUDE, latitude),
  );
  const sin = Math.sin((clamped * Math.PI) / 180);

  const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);

  // At the clamp the float lands a hair outside the world, which a floor would turn into
  // a whole cell past the edge of the map.
  return Math.min(1, Math.max(0, y));
}

function latitudeOf(y: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}

/**
 * The area a view of the map writes into the address: its box widened outwards to the
 * grid of `AREA_CELLS_PER_TILE` at its zoom, in the map's own pixels, so a cell is the
 * same size on the screen at every latitude. Outwards, so a listing at the edge of the
 * view is never left off the list. A box across the antimeridian that the widening closes
 * is the whole world.
 */
export function areaOfView(bounds: MapBounds, zoom: number): MapBounds {
  const cells = 2 ** Math.max(0, Math.floor(zoom)) * AREA_CELLS_PER_TILE;

  const down = (value: number) => Math.floor(value * cells) / cells;

  const up = (value: number) => Math.ceil(value * cells) / cells;

  const south = latitudeOf(up(worldY(bounds.south)));
  const north = latitudeOf(down(worldY(bounds.north)));
  const west = down(worldX(bounds.west));
  const east = up(worldX(bounds.east));

  if (bounds.west > bounds.east && east >= west) {
    return { south, north, west: -180, east: 180 };
  }

  return { south, north, west: longitudeOf(west), east: longitudeOf(east) };
}

/** A range of degrees widened about its middle to `MIN_HALF_SPAN` either way, if narrower. */
function atLeastMinimum(low: number, high: number): [number, number] {
  if (high - low >= 2 * MIN_HALF_SPAN) return [low, high];

  const middle = (low + high) / 2;

  return [middle - MIN_HALF_SPAN, middle + MIN_HALF_SPAN];
}
