import { describe, expect, it } from "vitest";
import { toApiIssue } from "./error-code.js";
import { MAX_PHOTO_BYTES, photoPath } from "./photo-files.js";
import {
  createPhotoSchema,
  photoFileSchema,
  photoOrderSchema,
} from "./photo.js";

const ID = "6d0f2c1e-1a2b-4c3d-8e5f-9a0b1c2d3e4f";

/** The rule each issue of an upload names. */
function codesOf(input: unknown): string[] {
  const { error } = createPhotoSchema.safeParse(input);

  return (error?.issues ?? []).map((issue) => toApiIssue(issue).code);
}

describe("createPhotoSchema", () => {
  it("takes a photo up to the limit", () => {
    expect(
      codesOf({ contentType: "image/webp", sizeBytes: MAX_PHOTO_BYTES }),
    ).toEqual([]);
  });

  it("names the rule a file breaks", () => {
    expect(codesOf({ contentType: "image/heic", sizeBytes: 1 })).toEqual([
      "PHOTO_TYPE_UNSUPPORTED",
    ]);
    expect(codesOf({ contentType: "image/png", sizeBytes: 0 })).toEqual([
      "PHOTO_SIZE_INVALID",
    ]);
    expect(
      codesOf({ contentType: "image/png", sizeBytes: MAX_PHOTO_BYTES + 1 }),
    ).toEqual(["PHOTO_TOO_LARGE"]);
  });
});

describe("photoOrderSchema", () => {
  it("refuses a photo named twice", () => {
    expect(photoOrderSchema.safeParse({ photoIds: [ID] }).success).toBe(true);
    expect(photoOrderSchema.safeParse({ photoIds: [ID, ID] }).success).toBe(
      false,
    );
  });
});

describe("photoFileSchema", () => {
  it("admits the variants and nothing else", () => {
    expect(photoFileSchema.safeParse("960.avif").success).toBe(true);
    expect(photoFileSchema.safeParse("961.avif").success).toBe(false);
    expect(photoFileSchema.safeParse("../uploads/x").success).toBe(false);
  });

  it("is the last segment of a variant's address", () => {
    expect(photoPath(ID, "480.webp")).toBe(`/photos/${ID}/480.webp`);
  });
});
