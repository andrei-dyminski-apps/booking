import { describe, expect, it } from "vitest";
import type { Listing } from "@repo/contracts";
import { boundsOfParam } from "./catalogue-search";
import {
  areaOfView,
  ASSUMED_MAP_SIZE,
  boundsAround,
  cameraTarget,
  fitsAtZoom,
  holdsCamera,
  initialCamera,
  MIN_ZOOM,
  offsetFromCenter,
  pointAtOffset,
  WORLD_CENTER,
  WORLD_ZOOM,
  zoomToFit,
} from "./map-camera";

const at = (latitude: number, longitude: number) =>
  ({ location: { latitude, longitude } }) as Listing;

describe("cameraTarget", () => {
  it("keeps a named viewport when the result page changes", () => {
    const area = { south: 38, west: -10, north: 39, east: -9 };
    const first = cameraTarget(area, [at(38.7, -9.1)]);

    expect(first).toEqual({ bounds: area, padding: 0, key: "38,-10,39,-9" });
    expect(cameraTarget(area, [])).toEqual(first);
  });

  it("fits new result points when the search has no viewport", () => {
    const bergen = cameraTarget(null, [at(60.4, 5.3)]);
    const lisbon = cameraTarget(null, [at(38.7, -9.1)]);

    expect(bergen.key).not.toEqual(lisbon.key);
    expect(lisbon.bounds).toEqual(boundsAround([at(38.7, -9.1)]));
    expect(cameraTarget(null, []).bounds).toBeNull();
  });
});

describe("the outliers of a wide page", () => {
  // Eighteen stays between Porto and Kyiv: one zoom step deeper than the whole world.
  const europe = Array.from({ length: 18 }, (_, index) =>
    at(38 + index * 1.1, -8.6 + index * 2.3),
  );
  const oulu = at(65, 25.5);
  const sydney = at(-33.9, 151.2);

  it("leaves a far stay out of the camera when the rest then fit a closer map", () => {
    expect(initialCamera(null, [...europe, oulu]).zoom).toBe(MIN_ZOOM + 1);
    expect(cameraTarget(null, [...europe, oulu, sydney]).bounds).toEqual(
      boundsAround(europe),
    );
  });

  it("leaves out two far stays that stand next to each other", () => {
    for (const pair of [
      [oulu, at(65.02, 25.52)],
      [oulu, oulu],
      [sydney, at(-33.8, 151)],
    ]) {
      expect(cameraTarget(null, [...europe, ...pair]).bounds).toEqual(
        boundsAround(europe),
      );
    }
  });

  it("leaves out no more stays than it takes", () => {
    const gothenburg = at(57.7, 12);
    const page = [...europe, gothenburg, oulu];

    expect(cameraTarget(null, page).bounds).toEqual(
      boundsAround([...europe, gothenburg]),
    );
  });

  it("keeps every stay when leaving a few out brings the map no closer", () => {
    const world = [...europe, sydney, at(-33.4, -70.7), at(35.7, 139.7)];

    expect(cameraTarget(null, world).bounds).toEqual(boundsAround(world));
  });

  it("keeps every stay on a phone's map, which leaving one out brings no closer", () => {
    const page = [...europe, at(40.4, 49.9)];
    const phone = { width: 358, height: 590 };

    expect(cameraTarget(null, page).bounds).toEqual(boundsAround(europe));
    expect(cameraTarget(null, page, phone).bounds).toEqual(boundsAround(page));
  });

  it("frames a map larger than the assumed one as the server did", () => {
    const page = [...europe, at(40.4, 49.9)];

    expect(cameraTarget(null, page, { width: 1200, height: 900 })).toEqual(
      cameraTarget(null, page),
    );
  });

  it("frames a small laptop's map as the server did, and at the same zoom", () => {
    const page = [...europe, oulu];
    // As measured in a 1280x585 window: a 720 px screen less the browser's own bars.
    const laptop = { width: 637, height: 451 };

    expect(initialCamera(null, page, laptop)).toEqual(
      initialCamera(null, page),
    );
  });

  it("keeps every stay of a page that fits a closer map as it is", () => {
    const portugal = [
      ...Array.from({ length: 19 }, (_, index) => at(38.7, -9.1 + index / 100)),
      at(41.2, -8.6),
    ];

    expect(cameraTarget(null, portugal).bounds).toEqual(boundsAround(portugal));
  });
});

describe("boundsOfParam", () => {
  it("reads a box the contract takes, and nothing else", () => {
    expect(boundsOfParam("-20,170,-10,-170")).toEqual({
      south: -20,
      west: 170,
      north: -10,
      east: -170,
    });
    expect(boundsOfParam("")).toBeNull();
    expect(boundsOfParam("10,0,5,10")).toBeNull();
    expect(boundsOfParam("not,a,box,here")).toBeNull();
  });
});

describe("boundsAround", () => {
  it("has no box for an empty page", () => {
    expect(boundsAround([])).toBeNull();
  });

  it("spans every listing on the page", () => {
    expect(
      boundsAround([at(38.7, -9.1), at(60.4, 5.3), at(41.2, -8.6)]),
    ).toEqual({ south: 38.7, north: 60.4, west: -9.1, east: 5.3 });
  });

  it("fits nearby listings on opposite sides of the antimeridian together", () => {
    expect(boundsAround([at(-18, -179.9), at(-17.8, 179.9)])).toEqual({
      south: -18,
      north: -17.8,
      west: 179.9,
      east: -179.9,
    });
  });

  it("uses the shortest arc for a page of listings around the world", () => {
    expect(
      boundsAround([at(0, -160), at(0, 110), at(0, -30), at(0, 170)]),
    ).toMatchObject({ west: 110, east: -30 });
  });

  it("widens a single point to a neighbourhood rather than a roof", () => {
    const box = boundsAround([at(38.7, -9.1)]);

    expect(box?.north).toBeCloseTo(38.715);
    expect(box?.south).toBeCloseTo(38.685);
    expect(box?.east).toBeCloseTo(-9.085);
    expect(box?.west).toBeCloseTo(-9.115);
  });

  it("clamps latitude and pads longitude on both sides of the antimeridian", () => {
    const north = boundsAround([at(90, 180)]);
    const south = boundsAround([at(-90, -180)]);

    expect(north?.north).toBe(90);
    expect(south?.south).toBe(-90);
    expect(north?.west).toBeCloseTo(179.985);
    expect(north?.east).toBeCloseTo(-179.985);
    expect(south?.west).toBeCloseTo(179.985);
    expect(south?.east).toBeCloseTo(-179.985);
  });
});

describe("areaOfView", () => {
  const lisbon = {
    south: 38.70123,
    west: -9.20456,
    north: 38.75789,
    east: -9.10987,
  };

  it("widens a view outwards, so nothing at its edge is left off", () => {
    const area = areaOfView(lisbon, 13);

    expect(area.south).toBeLessThanOrEqual(lisbon.south);
    expect(area.north).toBeGreaterThanOrEqual(lisbon.north);
    expect(area.west).toBeLessThanOrEqual(lisbon.west);
    expect(area.east).toBeGreaterThanOrEqual(lisbon.east);
  });

  it("writes the same area for a pan smaller than a cell", () => {
    const nudged = {
      south: lisbon.south + 0.0001,
      west: lisbon.west + 0.0001,
      north: lisbon.north + 0.0001,
      east: lisbon.east + 0.0001,
    };

    expect(areaOfView(nudged, 13)).toEqual(areaOfView(lisbon, 13));
  });

  it("uses coarser cells at a lower zoom", () => {
    const near = areaOfView(lisbon, 13);
    const far = areaOfView(lisbon, 8);

    expect(far.east - far.west).toBeGreaterThan(near.east - near.west);
  });

  it("keeps a view across the antimeridian in two halves", () => {
    const area = areaOfView(
      { south: -20, west: 175, north: -10, east: -175 },
      6,
    );

    expect(area.west).toBeGreaterThan(area.east);
    expect(area.west).toBeLessThanOrEqual(175);
    expect(area.east).toBeGreaterThanOrEqual(-175);
  });

  it("is the whole world when the widening closes the gap of a wrapped view", () => {
    expect(
      areaOfView({ south: -60, west: -179.9, north: 60, east: -179.95 }, 0),
    ).toMatchObject({ west: -180, east: 180 });
  });

  it("stays inside the latitudes a map can show", () => {
    const area = areaOfView(
      { south: -89, west: -180, north: 89, east: 180 },
      2,
    );

    expect(area.north).toBeCloseTo(85.0511, 3);
    expect(area.south).toBeCloseTo(-85.0511, 3);
    expect(area).toMatchObject({ west: -180, east: 180 });
  });
});

// 360 / 2^5 degrees: one tile of 256 px wide at zoom 5.
const TILE_AT_5 = 11.25;

describe("zoomToFit", () => {
  const strip = (west: number, east: number) => ({
    south: -1,
    north: 1,
    west,
    east,
  });

  it("takes the deepest whole zoom at which the box fits", () => {
    expect(zoomToFit(strip(0, TILE_AT_5), { width: 256, height: 512 })).toBe(5);
    expect(zoomToFit(strip(0, TILE_AT_5), { width: 255, height: 512 })).toBe(4);
  });

  it("keeps the padding clear on both sides", () => {
    const box = strip(0, TILE_AT_5);

    expect(zoomToFit(box, { width: 256 + 96, height: 512 }, 48)).toBe(5);
    expect(zoomToFit(box, { width: 256 + 95, height: 512 }, 48)).toBe(4);
  });

  it("is limited by the taller side in Mercator, not in degrees", () => {
    // Ten degrees near the pole are far taller on the map than at the equator.
    const equator = { south: -5, north: 5, west: 0, east: 1 };
    const north = { south: 70, north: 80, west: 0, east: 1 };
    const size = { width: 4096, height: 256 };

    expect(zoomToFit(north, size)).toBeLessThan(zoomToFit(equator, size));
  });

  it("measures a box across the antimeridian by its short way round", () => {
    const across = strip(180 - TILE_AT_5 / 2, -180 + TILE_AT_5 / 2);

    expect(zoomToFit(across, { width: 256, height: 512 })).toBe(5);
  });

  it("stays between the map's zoom limits", () => {
    expect(
      zoomToFit(
        { south: -80, north: 80, west: -180, east: 180 },
        ASSUMED_MAP_SIZE,
      ),
    ).toBe(MIN_ZOOM);
    expect(
      zoomToFit({ south: 1, north: 1, west: 1, east: 1 }, ASSUMED_MAP_SIZE),
    ).toBe(21);
  });
});

describe("initialCamera", () => {
  it("opens an empty page on the world", () => {
    expect(initialCamera(null, [])).toEqual({
      center: WORLD_CENTER,
      zoom: WORLD_ZOOM,
      key: "",
    });
  });

  it("carries the key of the target it was fitted to", () => {
    const area = { south: 38, west: -10, north: 39, east: -9 };

    expect(initialCamera(area, []).key).toBe(cameraTarget(area, []).key);
    expect(initialCamera(null, [at(38.7, -9.1)]).key).toBe(
      cameraTarget(null, [at(38.7, -9.1)]).key,
    );
  });

  it("centres a box across the antimeridian on it, not on the far side", () => {
    const { center } = initialCamera(
      { south: -20, west: 170, north: -10, east: -170 },
      [],
    );

    expect(Math.abs(center.lng)).toBe(180);
    expect(center.lat).toBeGreaterThan(-20);
    expect(center.lat).toBeLessThan(-10);
  });

  it("keeps every listing of the page inside the assumed map and clear of its padding", () => {
    const listings = [at(38.7, -9.1), at(41.2, -8.6), at(37.0, -7.9)];
    const camera = initialCamera(null, listings);
    const { padding } = cameraTarget(null, listings);

    for (const { location } of listings) {
      const { x, y } = offsetFromCenter(
        { lat: location.latitude, lng: location.longitude },
        camera,
      );
      expect(Math.abs(x)).toBeLessThanOrEqual(
        ASSUMED_MAP_SIZE.width / 2 - padding,
      );
      expect(Math.abs(y)).toBeLessThanOrEqual(
        ASSUMED_MAP_SIZE.height / 2 - padding,
      );
    }
  });
});

describe("fitsAtZoom", () => {
  // Spread west to east, so the width of the map is what limits the zoom.
  const listings = [at(40, -9), at(41, -3), at(40, 3)];
  const { bounds, padding } = cameraTarget(null, listings);
  const { zoom } = initialCamera(null, listings);

  it("holds the server's camera on a map at least the assumed size", () => {
    if (bounds === null) throw new Error("expected a box around the listings");

    expect(fitsAtZoom(bounds, ASSUMED_MAP_SIZE, padding, zoom)).toBe(true);
    expect(
      fitsAtZoom(bounds, { width: 1200, height: 900 }, padding, zoom),
    ).toBe(true);
  });

  it("refuses it on a phone's map, which is narrower than the assumed one", () => {
    if (bounds === null) throw new Error("expected a box around the listings");

    expect(fitsAtZoom(bounds, { width: 360, height: 540 }, padding, zoom)).toBe(
      false,
    );
  });
});

describe("holdsCamera", () => {
  // Fits the shallowest zoom but one with a far stay left out, height the tighter side.
  const page = [
    ...Array.from({ length: 18 }, (_, index) =>
      at(38 + index * 1.1, -8.6 + index * 2.3),
    ),
    at(65, 25.5),
  ];
  const camera = initialCamera(null, page);

  it("stays at the server's camera in a low window, whose own fit would zoom out", () => {
    const low = { width: 635, height: 400 };

    expect(initialCamera(null, page, low).zoom).toBeLessThan(camera.zoom);
    expect(holdsCamera(null, page, camera, low)).toBe(true);
  });

  it("lets it go once a price label no longer fits above or below", () => {
    expect(holdsCamera(null, page, camera, { width: 635, height: 360 })).toBe(
      false,
    );
  });

  it("gives up none of the room beside the listings, so a phone fits its own", () => {
    expect(holdsCamera(null, page, camera, { width: 358, height: 590 })).toBe(
      false,
    );
  });

  it("holds the world of an empty page, and no camera of another page", () => {
    const size = { width: 635, height: 400 };

    expect(holdsCamera(null, [], initialCamera(null, []), size)).toBe(true);
    expect(holdsCamera(null, [at(38.7, -9.1)], camera, size)).toBe(false);
  });
});

describe("offsetFromCenter", () => {
  it("puts the centre at the origin", () => {
    expect(
      offsetFromCenter(
        { lat: 38.7, lng: -9.1 },
        { center: { lat: 38.7, lng: -9.1 }, zoom: 12 },
      ),
    ).toEqual({ x: 0, y: 0 });
  });

  it("measures in pixels of the camera's zoom, north upwards", () => {
    const camera = { center: { lat: 0, lng: 0 }, zoom: 1 };

    // A quarter of the world eastwards, on a world 512 px wide.
    expect(offsetFromCenter({ lat: 0, lng: 90 }, camera).x).toBeCloseTo(128);
    expect(offsetFromCenter({ lat: 10, lng: 0 }, camera).y).toBeLessThan(0);
    expect(offsetFromCenter({ lat: -10, lng: 0 }, camera).y).toBeGreaterThan(0);
  });

  it("places a point across the antimeridian at its nearest copy", () => {
    const camera = { center: { lat: 0, lng: 179 }, zoom: 3 };
    const { x } = offsetFromCenter({ lat: 0, lng: -179 }, camera);

    expect(x).toBeCloseTo((2 / 360) * 256 * 8);
  });
});

describe("pointAtOffset", () => {
  it("lands where offsetFromCenter measured from", () => {
    const camera = { center: { lat: 41.0369, lng: 28.985 }, zoom: 12 };
    const point = pointAtOffset(camera, { x: 320, y: -320 });
    const { x, y } = offsetFromCenter(point, camera);

    // A centre is rounded to a millionth of a degree, a few centimetres on the ground.
    expect(x).toBeCloseTo(320, 0);
    expect(y).toBeCloseTo(-320, 0);
  });

  it("wraps a point past the antimeridian into the world", () => {
    const camera = { center: { lat: 0, lng: 179 }, zoom: 3 };
    const point = pointAtOffset(camera, { x: (4 / 360) * 256 * 8, y: 0 });

    expect(point.lng).toBeCloseTo(-177);
    expect(point.lat).toBeCloseTo(0);
  });
});
