import { mapBoundsParam, type Listing, type MapBounds } from "@repo/contracts";

/**
 * The least a box around the listings spans, in degrees either way — about a kilometre and
 * a half. One listing, or several in one street, would otherwise be fitted at the deepest
 * zoom the map has, which shows a roof rather than where the place is.
 */
const MIN_HALF_SPAN = 0.015;

/** The room the camera leaves around the listings, which a price label at the edge needs. */
const LISTINGS_PADDING = 48;

/** What is left of it above and below on a map lower than the server assumed: one label. */
const LOW_MAP_PADDING = 32;

/** The share of a page's listings the camera may leave out of view — see `framed`. */
const OUTLIER_SHARE = 0.1;

/**
 * A named area takes precedence. Without one, fit the points on the current page. The area
 * arrives parsed by the server, so the map's chunk carries no schema to read it again; its
 * key is the address's own spelling of it, which is what the view is compared against.
 * `size` is the map's, once there is one to measure: it decides what `framed` leaves out.
 */
export function cameraTarget(
  named: MapBounds | null,
  listings: Pick<Listing, "location">[],
  size: MapSize = ASSUMED_MAP_SIZE,
) {
  if (named !== null) {
    return { bounds: named, padding: 0, key: mapBoundsParam(named) };
  }

  const bounds = boundsAround(framed(listings, size));
  return {
    bounds,
    padding: LISTINGS_PADDING,
    key: bounds === null ? "" : `listings:${mapBoundsParam(bounds)}`,
  };
}

/**
 * The listings the camera is fitted to: all of them, unless a page so wide that it only
 * fits the map's shallowest zoom gains a step by leaving out a few far ones — one stay in
 * Lapland would otherwise press a page of European cities into a corner of the world, their
 * prices on top of each other. As few as it takes are left out, `OUTLIER_SHARE` of the page
 * at most, and of the ways to leave out that many the one the map comes closest with. They
 * stay on the list, and on the map a pan away; one larger than `ASSUMED_MAP_SIZE` often
 * shows them as it is. A page that fits any deeper, a search within a country, always shows
 * every result.
 *
 * Every order of removal is tried rather than the best single one each time: of two stays
 * in one far town, leaving out the first alone gains nothing.
 *
 * The step has to be gained on the map at hand: a phone's is narrower than the assumed one
 * and may stay at the shallowest zoom either way, where leaving a stay out only hides it. A
 * larger map is framed as the assumed one, which keeps it at the camera the server chose.
 */
function framed(
  listings: Pick<Listing, "location">[],
  size: MapSize,
): Pick<Listing, "location">[] {
  const allowed = Math.floor(listings.length * OUTLIER_SHARE);
  const smallest = {
    width: Math.min(size.width, ASSUMED_MAP_SIZE.width),
    height: Math.min(size.height, ASSUMED_MAP_SIZE.height),
  };
  let candidates = [listings];

  for (let left = 0; left <= allowed; left++) {
    let best = listings;
    let deepest = -Infinity;

    for (const candidate of candidates) {
      const zoom = fittedZoom(candidate, smallest);
      if (zoom > deepest) {
        best = candidate;
        deepest = zoom;
      }
    }

    if (deepest >= MIN_ZOOM + 1) return best;
    if (left < allowed) candidates = candidates.flatMap(withoutOneAtEdge);
  }

  return listings;
}

/**
 * The listings without one of those that hold a side of their box, for each side: leaving
 * out any other does not shrink it. Four ways at most, so a page of 24 has 16 to lose two.
 */
function withoutOneAtEdge(
  listings: Pick<Listing, "location">[],
): Pick<Listing, "location">[][] {
  const bounds = boundsAround(listings);
  if (bounds === null) return [];

  const { south, north, west, east } = bounds;
  const atEdge = new Set([
    listings.find(({ location }) => location.latitude === south),
    listings.find(({ location }) => location.latitude === north),
    listings.find(({ location }) => location.longitude === west),
    listings.find(({ location }) => location.longitude === east),
  ]);
  // A side widened to `MIN_HALF_SPAN` has no listing on it, and none to gain from.
  atEdge.delete(undefined);

  return [...atEdge].map((listing) =>
    listings.filter((other) => other !== listing),
  );
}

/** The zoom, fractions included, at which the listings would exactly fill the map. */
function fittedZoom(
  listings: Pick<Listing, "location">[],
  size: MapSize,
): number {
  const bounds = boundsAround(listings);

  return bounds === null ? MAX_ZOOM : exactZoom(bounds, size, LISTINGS_PADDING);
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

/** An empty page and no area in the address: the whole world, to pan from. */
export const WORLD_CENTER = { lat: 20, lng: 0 };
export const WORLD_ZOOM = 3;

/** The live map zooms out no further, and a camera fitted on the server neither. */
export const MIN_ZOOM = 3;
const MAX_ZOOM = 21;

const TILE_SIZE = 256;

/** A map's sides in CSS pixels. */
type MapSize = { width: number; height: number };

/**
 * The map the server fits its camera to before anything is measured: about the smallest a
 * laptop draws it. The width is a 1536 px window's, scrollbar and all, where the list
 * first takes half of it; the height a 720 px screen's, whose browser leaves some 585 px to
 * the page and 451 of them to the map. A larger map shows more around the same centre and
 * never less, so every listing the camera was fitted to stays in view. One a little lower
 * keeps it too — see `holdsCamera`.
 */
export const ASSUMED_MAP_SIZE: MapSize = { width: 590, height: 450 };

/**
 * The side of the static picture in CSS pixels. The Static Maps API draws at most 640 px
 * a side, so the picture is asked one zoom out at `scale=2`: 1280 of its pixels cover what
 * 1280 CSS pixels show at the camera's own zoom, which is the live map's geography exactly.
 */
export const STATIC_MAP_PIXELS = 1280;

/**
 * How far the two rows of the retina mosaic overlap, in CSS pixels. Google prints its
 * logo and the map data notice into the bottom-left corner of every picture, so the
 * lower row is drawn over that strip of the upper one: without it the notices of the
 * upper tiles would stand in the middle of the map.
 */
export const STATIC_TILE_OVERLAP = 32;

/** Where the map stands: a centre and a whole zoom, and the target `cameraTarget` keys. */
export type MapCamera = {
  center: { lat: number; lng: number };
  zoom: number;
  key: string;
};

/**
 * The camera `cameraTarget` asks for, worked out without a map: the deepest whole zoom
 * at which the box and its padding fit `size`, about the box's middle in the map's own
 * projection — what `fitBounds` settles on for a raster map of that size. The server
 * draws the static picture with it, and the live map starts there rather than at the
 * world and a jump.
 */
export function initialCamera(
  named: MapBounds | null,
  listings: Pick<Listing, "location">[],
  size: MapSize = ASSUMED_MAP_SIZE,
): MapCamera {
  const { bounds, padding, key } = cameraTarget(named, listings, size);
  if (bounds === null) return { center: WORLD_CENTER, zoom: WORLD_ZOOM, key };

  return {
    center: centerOf(bounds),
    zoom: zoomToFit(bounds, size, padding),
    key,
  };
}

/** The deepest whole zoom at which `bounds` fits `size` less `padding` on every side. */
export function zoomToFit(
  bounds: MapBounds,
  size: MapSize,
  padding = 0,
): number {
  const zoom = Math.floor(exactZoom(bounds, size, padding));

  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** The zoom at which the box touches the padding on its longer side, neither rounded nor capped. */
function exactZoom(bounds: MapBounds, size: MapSize, padding: number): number {
  const fit = (pixels: number, span: number) =>
    span > 0 ? Math.log2(Math.max(1, pixels) / (TILE_SIZE * span)) : MAX_ZOOM;

  return Math.min(
    fit(size.width - 2 * padding, longitudeSpan(bounds)),
    fit(size.height - 2 * padding, worldY(bounds.south) - worldY(bounds.north)),
  );
}

/**
 * Whether a map of `size` at `zoom`, centred on the box as `initialCamera` centres it,
 * holds the whole box clear of `padding`. A map at least `ASSUMED_MAP_SIZE` always does
 * at the server's zoom; a smaller one — a phone's above all — may not, and has to be
 * fitted to its own size rather than kept at the server's camera.
 */
export function fitsAtZoom(
  bounds: MapBounds,
  size: MapSize,
  padding: number,
  zoom: number,
): boolean {
  return zoomToFit(bounds, size, padding) >= zoom;
}

/**
 * Whether a live map of `size` can stay at the server's camera, where the static picture it
 * replaces was drawn, rather than be fitted anew and move under the pointer. A window lower
 * than the server assumed takes the room above and below the listings first: they are all
 * still in view there, and a zoom step out would cost more than the margin.
 */
export function holdsCamera(
  named: MapBounds | null,
  listings: Pick<Listing, "location">[],
  camera: MapCamera,
  size: MapSize,
): boolean {
  const { bounds, padding, key } = cameraTarget(named, listings);
  if (key !== camera.key) return false;
  if (bounds === null) return true;

  const spare = Math.max(0, padding - LOW_MAP_PADDING);
  return fitsAtZoom(
    bounds,
    { width: size.width, height: size.height + 2 * spare },
    padding,
    camera.zoom,
  );
}

/** The box's middle in Mercator, rounded so one box writes one picture's address. */
function centerOf(bounds: MapBounds) {
  let x = worldX(bounds.west) + longitudeSpan(bounds) / 2;
  if (x > 1) x -= 1;
  const y = (worldY(bounds.north) + worldY(bounds.south)) / 2;

  return { lat: round(latitudeOf(y)), lng: round(longitudeOf(x)) };
}

/**
 * Where a point stands from the camera's centre, in CSS pixels at the camera's zoom: the
 * offset the server places a price at over the static picture. Across the antimeridian
 * the copy of the point nearest the centre is the one in view, as on the live map.
 */
export function offsetFromCenter(
  point: { lat: number; lng: number },
  camera: Pick<MapCamera, "center" | "zoom">,
): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** camera.zoom;
  let x = worldX(point.lng) - worldX(camera.center.lng);
  x -= Math.round(x);

  return {
    x: x * scale,
    y: (worldY(point.lat) - worldY(camera.center.lat)) * scale,
  };
}

/**
 * The point that stands `offset` CSS pixels from the camera's centre at its zoom — the
 * inverse of `offsetFromCenter`, rounded like a centre: where each tile of the static
 * mosaic is centred.
 */
export function pointAtOffset(
  camera: Pick<MapCamera, "center" | "zoom">,
  offset: { x: number; y: number },
): { lat: number; lng: number } {
  const scale = TILE_SIZE * 2 ** camera.zoom;
  let x = worldX(camera.center.lng) + offset.x / scale;
  x -= Math.floor(x);

  return {
    lat: round(latitudeOf(worldY(camera.center.lat) + offset.y / scale)),
    lng: round(longitudeOf(x)),
  };
}

/** The width of a box as a share of the world, the antimeridian crossed eastwards. */
function longitudeSpan({ west, east }: MapBounds): number {
  const span = worldX(east) - worldX(west);

  return span < 0 ? span + 1 : span;
}

function round(degrees: number): number {
  return Math.round(degrees * 1e6) / 1e6;
}

/** A range of degrees widened about its middle to `MIN_HALF_SPAN` either way, if narrower. */
function atLeastMinimum(low: number, high: number): [number, number] {
  if (high - low >= 2 * MIN_HALF_SPAN) return [low, high];

  const middle = (low + high) / 2;

  return [middle - MIN_HALF_SPAN, middle + MIN_HALF_SPAN];
}
