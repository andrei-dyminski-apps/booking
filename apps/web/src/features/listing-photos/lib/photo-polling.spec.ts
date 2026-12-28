import { describe, expect, it } from "vitest";
import type { ListingPhoto } from "@repo/contracts";
import { awaitedOf, pollDelay } from "./photo-polling";

const pending: ListingPhoto = { id: "pending", status: "PENDING" };
const processing: ListingPhoto = { id: "processing", status: "PROCESSING" };
const failed: ListingPhoto = {
  id: "failed",
  status: "FAILED",
  failure: "NOT_A_PICTURE",
};
const ready: ListingPhoto = {
  id: "ready",
  status: "READY",
  width: 1200,
  height: 800,
  placeholder: "data:image/webp;base64,AA==",
};

describe("awaitedOf", () => {
  it("waits for a photo uploaded elsewhere, and not for this tab's own upload", () => {
    expect(awaitedOf([ready, pending], new Set())).toBe("uploading");
    // `null` is an upload the API has given no photo yet.
    expect(awaitedOf([ready, pending], new Set([null, "pending"]))).toBeNull();
  });

  it("puts a photo being prepared before one still on its way", () => {
    expect(awaitedOf([pending, processing], new Set())).toBe("preparing");
  });

  it("waits for nothing once every photo is ready or failed", () => {
    expect(awaitedOf([ready, failed], new Set())).toBeNull();
    expect(awaitedOf([], new Set())).toBeNull();
  });
});

describe("pollDelay", () => {
  it("asks often only for a photo being prepared, and only for the first minute", () => {
    expect(pollDelay("preparing", 0)).toBeLessThan(pollDelay("uploading", 0));
    expect(pollDelay("preparing", 60_000)).toBe(pollDelay("uploading", 0));
  });
});
