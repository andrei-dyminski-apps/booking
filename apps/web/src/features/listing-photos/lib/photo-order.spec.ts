import { describe, expect, it } from "vitest";
import type { ListingPhoto } from "@repo/contracts";
import { becameReady, moved, reordered } from "./photo-order";

describe("moved", () => {
  it("puts an item anywhere among the rest, either way", () => {
    expect(moved(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moved(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moved(["a", "b", "c", "d"], 1, 3)).toEqual(["a", "c", "d", "b"]);
    expect(moved(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});

describe("reordered", () => {
  it("keeps the order that was asked for over the photos there are now", () => {
    const now = [{ id: "a" }, { id: "c" }, { id: "new" }];

    expect(reordered(now, ["c", "removed", "a"])).toEqual([
      { id: "c" },
      { id: "a" },
      { id: "new" },
    ]);
  });
});

describe("becameReady", () => {
  const preparing = (id: string): ListingPhoto => ({
    id,
    status: "PROCESSING",
  });

  const ready = (id: string): ListingPhoto => ({
    id,
    status: "READY",
    width: 1200,
    height: 800,
    placeholder: "data:image/webp;base64,AA==",
  });

  it("notices a photo prepared since, whoever added it", () => {
    expect(becameReady([preparing("a")], [ready("a")])).toBe(true);
    expect(becameReady([ready("a")], [ready("a"), ready("b")])).toBe(true);
  });

  it("is quiet about a new order, a removal and one still being prepared", () => {
    expect(
      becameReady([ready("a"), ready("b")], [ready("b"), ready("a")]),
    ).toBe(false);
    expect(becameReady([ready("a"), ready("b")], [ready("b")])).toBe(false);
    expect(becameReady([], [preparing("a")])).toBe(false);
  });
});
