import { createHmac } from "node:crypto";
import { createStaticMapsUrl } from "@vis.gl/react-google-maps/server";
import { GOOGLE_MAPS_LANGUAGE } from "#shared/config";
import {
  pointAtOffset,
  STATIC_MAP_PIXELS,
  STATIC_TILE_OVERLAP,
  type MapCamera,
} from "./map-camera";

/** The signed pictures a wide screen shows before the live map, one set per density. */
export type StaticMap = {
  /** One picture of `STATIC_MAP_PIXELS` CSS pixels, a pixel of it to each. */
  picture: string;
  /**
   * The same area as four tiles, left to right and top to bottom, at two pixels to each
   * CSS pixel: a retina screen's own density, which the API's 640 px cap only reaches in
   * pieces.
   */
  tiles: [string, string, string, string];
};

/**
 * The addresses of the static map the catalogue stands on until the live map replaces
 * it, signed. Server only: the secret never leaves this process. No markers in either —
 * the prices are this page's own buttons over it. Both are JPEG, lighter than the default
 * PNG and answered sooner by the API.
 *
 * The picture is asked one zoom out at `scale=2`, so it covers `STATIC_MAP_PIXELS` at the
 * camera's own geography within the API's 640 px, at half a retina screen's density. The
 * tiles are asked at the camera's zoom, each a quarter of the same area centred on its
 * own middle. The rows overlap by `STATIC_TILE_OVERLAP`, so the mosaic is that much
 * shorter than the picture.
 */
export function staticMapUrls({
  apiKey,
  secret,
  camera,
}: {
  apiKey: string;
  secret: string;
  camera: MapCamera;
}): StaticMap {
  const side = STATIC_MAP_PIXELS / 2;

  const url = (center: MapCamera["center"], zoom: number): string =>
    signUrl(
      createStaticMapsUrl({
        apiKey,
        width: side,
        height: side,
        scale: 2,
        center,
        zoom,
        format: "jpg",
        language: GOOGLE_MAPS_LANGUAGE,
      }),
      secret,
    );

  const tile = (column: -1 | 1, row: -1 | 1) =>
    url(
      pointAtOffset(camera, {
        x: (column * side) / 2,
        y: (row * (side - STATIC_TILE_OVERLAP)) / 2,
      }),
      camera.zoom,
    );

  return {
    picture: url(camera.center, camera.zoom - 1),
    tiles: [tile(-1, -1), tile(1, -1), tile(-1, 1), tile(1, 1)],
  };
}

/**
 * Google's URL signature: an HMAC-SHA1 of the path and query under the URL-safe base64
 * secret, appended as `signature` in URL-safe base64 with its padding, as Google's own
 * samples write it. The query is signed exactly as it is sent, so nothing may touch the
 * address after this.
 */
export function signUrl(url: string, secret: string): string {
  const { pathname, search } = new URL(url);
  const signature = createHmac("sha1", Buffer.from(secret, "base64url"))
    .update(pathname + search)
    .digest("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_");

  return `${url}&signature=${signature}`;
}
