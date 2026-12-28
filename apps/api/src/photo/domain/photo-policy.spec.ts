import { PHOTO_FILES } from "@repo/contracts";
import { objectPrefixOf, removableKeys, seedObjectPrefix } from "./photo-keys";
import { deletionRetryAt, uploadDeletableAt } from "./photo-policy";

const now = new Date("2026-12-27T12:00:00.000Z");

describe("uploadDeletableAt", () => {
  it("waits for the address of a photo just added to expire", () => {
    const createdAt = new Date("2026-12-27T11:59:00.000Z");

    expect(uploadDeletableAt(createdAt, now)).toEqual(
      new Date("2026-12-27T12:05:00.000Z"),
    );
  });

  it("does not wait once it has", () => {
    const createdAt = new Date("2026-12-27T10:00:00.000Z");

    expect(uploadDeletableAt(createdAt, now)).toEqual(now);
  });
});

describe("deletionRetryAt", () => {
  it("doubles the pause up to six hours", () => {
    const pauses = [1, 2, 3, 50].map(
      (attempts) =>
        (deletionRetryAt(attempts, now).getTime() - now.getTime()) / 60_000,
    );

    expect(pauses).toEqual([1, 2, 4, 360]);
  });
});

describe("removableKeys", () => {
  it("names every variant of a host's photo", () => {
    expect(removableKeys(objectPrefixOf("a"))).toEqual(
      PHOTO_FILES.map((file) => `photos/a/${file}`),
    );
  });

  it("names nothing of a picture the demo shares", () => {
    expect(removableKeys(seedObjectPrefix("loft"))).toEqual([]);
  });
});
