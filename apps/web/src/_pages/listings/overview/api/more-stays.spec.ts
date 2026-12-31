import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ListingPage, ListingQuery } from "@repo/contracts";
import { listingsApi } from "#shared/api";
import { readMoreStays } from "./more-stays";

const query = { cursor: "second" } as ListingQuery;
const held: ListingPage = { items: [], nextCursor: "sixth" };
const answered: ListingPage = { items: [], nextCursor: "third" };
const { signal } = new AbortController();

describe("readMoreStays", () => {
  const page = vi.spyOn(listingsApi, "page");

  beforeEach(() => {
    page.mockReset().mockResolvedValue(answered);
  });

  it("puts the held pages back instead of asking for one", async () => {
    expect(await readMoreStays(query, signal, held)).toEqual(held);
    expect(page).not.toHaveBeenCalled();
  });

  it.each([
    ["nothing is held", undefined],
    ["this build cannot read what is held", { items: "24 stays" }],
  ])("asks for the next page when %s", async (_, unread) => {
    expect(await readMoreStays(query, signal, unread)).toEqual(answered);
    expect(page).toHaveBeenCalledWith(query, { cache: "no-store" }, signal);
  });
});
