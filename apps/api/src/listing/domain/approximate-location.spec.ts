import { APPROXIMATE_LOCATION_RADIUS_M } from "@repo/contracts";
import {
  approximateLocation,
  distanceInMetres,
  keepsPublishedPoint,
  type MapPoint,
} from "./approximate-location";

/** A seeded generator (mulberry32), so a failure replays. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** The same two numbers every call: the distance's `u`, then the bearing's `v`. */
function fixed(u: number, v: number): () => number {
  let call = 0;
  return () => (call++ % 2 === 0 ? u : v);
}

const lisbon: MapPoint = { latitude: 38.7105, longitude: -9.1302 };
const draws = 20_000;

describe("approximateLocation", () => {
  it("always lands within the radius of the exact point", () => {
    const random = seeded(1);

    for (let i = 0; i < draws; i++) {
      const point = approximateLocation(lisbon, random);
      expect(distanceInMetres(lisbon, point)).toBeLessThanOrEqual(
        APPROXIMATE_LOCATION_RADIUS_M + 1e-6,
      );
    }
  });

  it("puts the farthest draw on the edge of the circle", () => {
    expect(
      distanceInMetres(lisbon, approximateLocation(lisbon, fixed(1, 0.3))),
    ).toBeCloseTo(APPROXIMATE_LOCATION_RADIUS_M, 3);
  });

  it("spreads the draws evenly over the disc rather than crowding the centre", () => {
    const random = seeded(2);
    let inner = 0;
    let north = 0;

    for (let i = 0; i < draws; i++) {
      const point = approximateLocation(lisbon, random);
      if (distanceInMetres(lisbon, point) < APPROXIMATE_LOCATION_RADIUS_M / 2)
        inner++;
      if (point.latitude > lisbon.latitude) north++;
    }

    // The inner half of the radius is a quarter of the area; `R·u` would put half there.
    expect(inner / draws).toBeCloseTo(0.25, 1);
    expect(north / draws).toBeCloseTo(0.5, 1);
  });

  it("wraps the longitude at the antimeridian", () => {
    const fiji: MapPoint = { latitude: -16.5, longitude: 179.9999 };
    const east = approximateLocation(fiji, fixed(1, 0.25));

    expect(east.longitude).toBeLessThan(-179);
    expect(east.longitude).toBeGreaterThanOrEqual(-180);
    expect(distanceInMetres(fiji, east)).toBeCloseTo(
      APPROXIMATE_LOCATION_RADIUS_M,
      3,
    );
  });

  it("stays on the globe at the poles", () => {
    const random = seeded(3);

    for (const pole of [
      { latitude: 90, longitude: 0 },
      { latitude: -89.9999, longitude: 45 },
    ]) {
      for (let i = 0; i < 1_000; i++) {
        const point = approximateLocation(pole, random);
        expect(Math.abs(point.latitude)).toBeLessThanOrEqual(90);
        expect(Math.abs(point.longitude)).toBeLessThanOrEqual(180);
        expect(distanceInMetres(pole, point)).toBeLessThanOrEqual(
          APPROXIMATE_LOCATION_RADIUS_M + 1e-6,
        );
      }
    }
  });

  it.each([90, -90])("spreads the bearings around latitude %s", (latitude) => {
    const pole = { latitude, longitude: 10 };
    const points = [0, 0.25, 0.5, 0.75].map((turn) =>
      approximateLocation(pole, fixed(0.25, turn)),
    );

    expect(
      points.map((point) => Math.round(point.longitude)).sort((a, b) => a - b),
    ).toEqual([-170, -80, 10, 100]);
    for (const point of points) {
      expect(distanceInMetres(pole, point)).toBeCloseTo(
        APPROXIMATE_LOCATION_RADIUS_M / 2,
        6,
      );
    }
  });
});

describe("keepsPublishedPoint", () => {
  // On the edge of the circle, due north of Lisbon.
  const published = approximateLocation(lisbon, fixed(1, 0));

  const north = (metres: number): MapPoint => ({
    latitude: lisbon.latitude + metres / 111_195,
    longitude: lisbon.longitude,
  });

  it("keeps the point while the exact one has not moved", () => {
    expect(keepsPublishedPoint(published, lisbon, { ...lisbon })).toBe(true);
  });

  it("keeps the point through a move that leaves the true place inside its circle", () => {
    expect(keepsPublishedPoint(published, lisbon, north(300))).toBe(true);
    expect(keepsPublishedPoint(published, north(300), lisbon)).toBe(true);
  });

  it("draws again once the true place would fall outside the circle", () => {
    expect(keepsPublishedPoint(published, lisbon, north(-50))).toBe(false);
  });
});
