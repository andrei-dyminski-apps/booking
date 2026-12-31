import { describe, expect, it } from "vitest";
import { photoSrcSet } from "./photo-sources";

describe("photoSrcSet", () => {
  it("offers every width of a photo larger than all of them", () => {
    expect(photoSrcSet({ id: "a", width: 4000 }, "avif")).toBe(
      "/photos/a/480.avif 480w, /photos/a/672.avif 672w, /photos/a/960.avif 960w, /photos/a/1600.avif 1600w, /photos/a/2880.avif 2880w",
    );
  });

  it("states the real width of a smaller one, once", () => {
    expect(photoSrcSet({ id: "a", width: 1200 }, "webp")).toBe(
      "/photos/a/480.webp 480w, /photos/a/672.webp 672w, /photos/a/960.webp 960w, /photos/a/1600.webp 1200w",
    );
    expect(photoSrcSet({ id: "a", width: 960 }, "webp")).toBe(
      "/photos/a/480.webp 480w, /photos/a/672.webp 672w, /photos/a/960.webp 960w",
    );
    expect(photoSrcSet({ id: "a", width: 300 }, "webp")).toBe(
      "/photos/a/480.webp 300w",
    );
  });
});
