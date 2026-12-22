import { describe, expect, it } from "vitest";
import { heldRows } from "./use-cursor-feed";

const rows = (...ids: string[]) => ids.map((id) => ({ id }));

describe("heldRows", () => {
  it("keeps a row a new arrival pushed out of the first batch", () => {
    expect(
      heldRows(rows("a", "b", "c"), rows("d", "e"), rows("new", "a", "b"), []),
    ).toEqual(rows("c", "d", "e"));
  });

  it("does not bring back a row dropped from the first batch", () => {
    expect(
      heldRows(rows("a", "b", "c"), rows("d"), rows("new", "a", "c"), ["b"]),
    ).toEqual(rows("d"));
  });

  it("does not bring back a row dropped from the loaded ones", () => {
    expect(
      heldRows(rows("a", "b"), rows("c", "d"), rows("new", "a"), ["d"]),
    ).toEqual(rows("b", "c"));
  });

  it("holds nothing the new first batch already shows", () => {
    expect(heldRows(rows("a", "b"), rows("c"), rows("a", "b"), [])).toEqual(
      rows("c"),
    );
  });
});
