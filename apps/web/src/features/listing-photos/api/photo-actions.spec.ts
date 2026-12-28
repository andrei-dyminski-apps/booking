import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ListingPhoto } from "@repo/contracts";
import { CATALOGUE_TAG, listingTag } from "#shared/config";
import { publishPhotosAction } from "./photo-actions";

const LISTING_ID = "6d0f2c1e-1a2b-4c3d-8e5f-9a0b1c2d3e4f";

const { cache, editable, revalidateTag, updateTag } = vi.hoisted(() => ({
  cache: new Map<string, unknown>(),
  editable: vi.fn<() => Promise<{ photos: ListingPhoto[] }>>(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidateTag,
  updateTag,
  /** Next's own contract: the function runs only for a key the cache does not hold. */
  unstable_cache:
    (read: () => Promise<unknown>, key: string[]) =>
    async (): Promise<unknown> => {
      const name = key.join();

      if (!cache.has(name)) cache.set(name, await read());

      return cache.get(name);
    },
}));

vi.mock("#shared/api", () => ({
  listingsApi: { editable },
  photosApi: {},
  refusedWith: () => false,
}));

const ready = (id: string): ListingPhoto => ({
  id,
  status: "READY",
  width: 1600,
  height: 1067,
  placeholder: "data:image/webp;base64,AA==",
});

describe("publishPhotosAction", () => {
  beforeEach(() => {
    cache.clear();
    vi.clearAllMocks();
  });

  it("tells the catalogue of the first photo of a listing nobody has opened", async () => {
    editable.mockResolvedValue({ photos: [ready("a")] });

    await publishPhotosAction(LISTING_ID);

    expect(updateTag).toHaveBeenCalledWith(listingTag(LISTING_ID));
    expect(revalidateTag).toHaveBeenCalledWith(CATALOGUE_TAG, "max");
  });

  it("empties the cache once per set of photos, however often it is called", async () => {
    editable.mockResolvedValue({ photos: [ready("a")] });
    await publishPhotosAction(LISTING_ID);
    await publishPhotosAction(LISTING_ID);
    expect(revalidateTag).toHaveBeenCalledTimes(1);

    editable.mockResolvedValue({ photos: [ready("a"), ready("b")] });
    await publishPhotosAction(LISTING_ID);
    await publishPhotosAction(LISTING_ID);
    expect(revalidateTag).toHaveBeenCalledTimes(2);
  });

  it("says nothing of a listing with no photo to show yet", async () => {
    editable.mockResolvedValue({ photos: [{ id: "a", status: "PROCESSING" }] });

    await publishPhotosAction(LISTING_ID);

    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
