import { describe, expect, it } from "vitest";
import type { Listing } from "@repo/contracts";
import { boundsOfParam } from "./catalogue-search";
import { areaOfView, boundsAround, cameraTarget } from "./map-camera";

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
