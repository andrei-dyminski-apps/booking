import { describe, expect, it } from "vitest";
import {
  holdSnapshot,
  readSnapshot,
  snapshotToSave,
} from "./catalogue-snapshot";

const HREF = "/listings?sort=priceAsc";
const saved = { extra: { items: [], nextCursor: "third" }, scrollY: 6_000 };

function viewAt(scrollY: number) {
  const view = Object.assign(new EventTarget(), { scrollY });

  return {
    view,
    input: (type: string) => view.dispatchEvent(new Event(type)),
    scroll: (to: number) => {
      view.scrollY = to;
      view.dispatchEvent(new Event("scroll"));
    },
  };
}

describe("readSnapshot", () => {
  const entry = { href: HREF, after: "second", ...saved };

  it("reads what was saved for this search and this first page", () => {
    expect(readSnapshot(entry, HREF, "second")).toEqual(saved);
  });

  it.each([
    ["nothing", undefined],
    ["another search", { ...entry, href: "/listings" }],
    ["a first page that ended elsewhere", { ...entry, after: "other" }],
    ["a position that is not a number", { ...entry, scrollY: "6000" }],
    ["a position that is not finite", { ...entry, scrollY: Infinity }],
    ["no pages", { href: HREF, after: "second", scrollY: 0 }],
  ])("drops %s", (_, snapshot) => {
    expect(readSnapshot(snapshot, HREF, "second")).toBeNull();
  });
});

describe("snapshotToSave", () => {
  it("keeps the held pages and their position while only the first page is shown", () => {
    const held = holdSnapshot(saved, viewAt(0).view);

    expect(snapshotToSave(null, 0, held)).toEqual(saved);
  });

  it("keeps the held pages at the position the visitor scrolled to", () => {
    const { view, input, scroll } = viewAt(0);
    const held = holdSnapshot(saved, view);
    input("wheel");
    scroll(300);

    expect(snapshotToSave(null, 300, held)).toEqual({ ...saved, scrollY: 300 });
  });

  it("saves the pages on the screen over the held ones", () => {
    const extra = { items: [], nextCursor: null };
    const held = holdSnapshot(saved, viewAt(0).view);

    expect(snapshotToSave(extra, 900, held)).toEqual({ extra, scrollY: 900 });
  });

  it("saves the first page alone when nothing is held", () => {
    expect(snapshotToSave(null, 120, null)).toEqual({
      extra: null,
      scrollY: 120,
    });
  });
});

describe("holdSnapshot", () => {
  it("goes back to the saved position when the visitor has not scrolled", () => {
    const { view, input } = viewAt(0);
    const held = holdSnapshot(saved, view);
    input("pointerdown");

    expect(held.scrollTarget()).toBe(6_000);
  });

  it("does not take the browser's own scroll restoration for the visitor's", () => {
    const { view, scroll } = viewAt(0);
    const held = holdSnapshot(saved, view);
    scroll(2_400);

    expect(held.scrollTarget()).toBe(6_000);
  });

  it.each(["wheel", "touchmove", "pointerdown", "keydown"])(
    "leaves the visitor where they scrolled to with %s",
    (type) => {
      const { view, input, scroll } = viewAt(2_400);
      const held = holdSnapshot(saved, view);
      input(type);
      scroll(0);

      expect(held.scrollTarget()).toBeNull();
    },
  );

  it("stops listening once released", () => {
    const { view, input, scroll } = viewAt(0);
    const held = holdSnapshot(saved, view);
    held.release();
    input("wheel");
    scroll(300);

    expect(held.scrollTarget()).toBe(6_000);
  });
});
