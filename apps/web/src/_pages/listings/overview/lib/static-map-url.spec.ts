import { describe, expect, it } from "vitest";
import { offsetFromCenter } from "./map-camera";
import { signUrl, staticMapUrls } from "./static-map-url";

describe("signUrl", () => {
  it("signs the path and query as Google's own example does", () => {
    // The key, URL and signature of Google's documentation on digital signatures.
    const url =
      "https://maps.googleapis.com/maps/api/geocode/json?address=New+York&client=clientID";

    expect(signUrl(url, "vNIXE0xscrmjlyV-12Nj_BvUPaw=")).toBe(
      `${url}&signature=chaRF2hTJKOScPr-RQCEhZbSzIE=`,
    );
  });
});

describe("staticMapUrls", () => {
  const camera = { center: { lat: 38.7, lng: -9.1 }, zoom: 12, key: "" };
  const urls = staticMapUrls({
    apiKey: "key",
    secret: "vNIXE0xscrmjlyV-12Nj_BvUPaw=",
    camera,
  });

  it("asks one zoom out at double scale in JPEG, without markers, and signs it last", () => {
    const url = new URL(urls.picture);

    expect(url.origin + url.pathname).toBe(
      "https://maps.googleapis.com/maps/api/staticmap",
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      key: "key",
      size: "640x640",
      scale: "2",
      zoom: "11",
      center: "38.7,-9.1",
      format: "jpg",
      language: "en",
    });
    expect(url.searchParams.has("markers")).toBe(false);
    expect([...url.searchParams.keys()].at(-1)).toBe("signature");
  });

  it("tiles the same area at the camera's zoom, in JPEG, the rows overlapping", () => {
    const corners = urls.tiles.map((tile) => {
      const url = new URL(tile);
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        size: "640x640",
        scale: "2",
        zoom: "12",
        format: "jpg",
      });
      expect(url.searchParams.has("markers")).toBe(false);
      expect([...url.searchParams.keys()].at(-1)).toBe("signature");

      const [lat = NaN, lng = NaN] = (url.searchParams.get("center") ?? "")
        .split(",")
        .map(Number);
      const { x, y } = offsetFromCenter({ lat, lng }, camera);

      return [Math.round(x), Math.round(y)];
    });

    // Left to right, top to bottom: each tile 640 CSS px, the rows overlapping by 32.
    expect(corners).toEqual([
      [-320, -304],
      [320, -304],
      [-320, 304],
      [320, 304],
    ]);
  });
});
