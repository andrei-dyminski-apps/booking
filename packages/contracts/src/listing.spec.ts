import { describe, expect, it } from "vitest";
import { listingQuerySchema } from "./listing.js";
import { mapBoundsParam } from "./listing-search.js";

const boundsOf = (bounds: string) =>
  listingQuerySchema.parse({ bounds }).bounds;

const codesOf = (bounds: string) => {
  const result = listingQuerySchema.safeParse({ bounds });

  if (result.success) throw new Error("The bounds were expected to be refused");

  return result.error.issues.map((issue) => ({
    path: issue.path,
    code: (issue as { rule?: { code: string } }).rule?.code,
  }));
};

describe("bounds of the catalogue query", () => {
  it("reads south,west,north,east into a box", () => {
    expect(boundsOf("38.69,-9.2,38.75,-9.1")).toEqual({
      south: 38.69,
      west: -9.2,
      north: 38.75,
      east: -9.1,
    });
  });

  it("takes the edges of the world and a box across the antimeridian", () => {
    expect(boundsOf("-90,-180,90,180")).toEqual({
      south: -90,
      west: -180,
      north: 90,
      east: 180,
    });
    expect(boundsOf("-20,170,-10,-170")).toEqual({
      south: -20,
      west: 170,
      north: -10,
      east: -170,
    });
  });

  it("reads a blank as no box at all", () => {
    expect(listingQuerySchema.parse({ bounds: "" }).bounds).toBeUndefined();
  });

  it("refuses a box it cannot read under one code", () => {
    for (const bounds of [
      "1,2,3",
      "1,2,3,4,5",
      "a,b,c,d",
      "1,2,,4",
      " 1,2,3,4",
      "1e1,2,3,4",
      "Infinity,2,3,4",
      "0x1,2,3,4",
      "-91,0,10,10",
      "0,0,91,10",
      "0,-181,10,10",
      "0,0,10,180.5",
    ]) {
      expect(codesOf(bounds)).toEqual([
        { path: ["bounds"], code: "MAP_BOUNDS_INVALID" },
      ]);
    }
  });

  it("refuses a box whose south edge is above its north edge", () => {
    expect(codesOf("10,0,5,10")).toEqual([
      { path: ["bounds"], code: "MAP_BOUNDS_INVERTED" },
    ]);
  });
});

describe("mapBoundsParam", () => {
  it("writes a box rounded to five decimals, without trailing zeros", () => {
    expect(
      mapBoundsParam({
        south: 38.123456789,
        west: -9.5,
        north: 40,
        east: -0.000001,
      }),
    ).toBe("38.12346,-9.5,40,0");
  });

  it("writes what the schema reads back as the same box", () => {
    const bounds = { south: -20.5, west: 170.25, north: -10, east: -170.125 };

    expect(boundsOf(mapBoundsParam(bounds))).toEqual(bounds);
  });

  it("rounds all four edges of a map viewport outward", () => {
    const bounds = {
      south: -38.123451,
      west: -9.123451,
      north: 38.123451,
      east: 9.123451,
    };

    expect(mapBoundsParam(bounds, "outward")).toBe(
      "-38.12346,-9.12346,38.12346,9.12346",
    );
  });

  it("writes all longitudes when rounding closes the gap of a wrapped box", () => {
    const bounds = { south: -90, west: 0.000001, north: 90, east: 0 };

    expect(mapBoundsParam(bounds)).toBe("-90,-180,90,180");
  });

  it("writes all longitudes when outward rounding overlaps the wrapped edges", () => {
    const bounds = { south: -90, west: 0.000002, north: 90, east: 0.000001 };

    expect(mapBoundsParam(bounds, "outward")).toBe("-90,-180,90,180");
  });

  it("keeps a narrow unwrapped box local when its edges round together", () => {
    const bounds = { south: -90, west: 0, north: 90, east: 0.000001 };

    expect(mapBoundsParam(bounds)).toBe("-90,0,90,0");
  });
});
