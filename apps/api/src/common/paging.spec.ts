import { pageCursors, seekPage, type Page, type PageBoundary } from "./paging";

type Cursor = PageBoundary & { at: number };

const reader = (pages: { from: Cursor | null; page: Page<number> }[]) => {
  const asked: (Cursor | null)[] = [];

  const read = (cursor: Cursor | null) => {
    asked.push(cursor);
    const found = pages.find(({ from }) => from === cursor);
    if (found === undefined) throw new Error("unexpected read");
    return Promise.resolve(found.page);
  };

  return { asked, read };
};

describe("seekPage", () => {
  it("answers a forward page as it was read", async () => {
    const cursor: Cursor = { at: 2 };
    const { asked, read } = reader([
      { from: cursor, page: { items: [], hasMore: false } },
    ]);

    await expect(seekPage(cursor, read)).resolves.toEqual({
      page: { items: [], hasMore: false },
      cursor,
    });
    expect(asked).toEqual([cursor]);
  });

  it("answers a previous page with rows before it as it was read", async () => {
    const cursor: Cursor = { at: 5, backwards: true };
    const { read } = reader([
      { from: cursor, page: { items: [3, 4], hasMore: true } },
    ]);

    await expect(seekPage(cursor, read)).resolves.toEqual({
      page: { items: [3, 4], hasMore: true },
      cursor,
    });
  });

  it("answers the first page when a previous page reaches the start", async () => {
    const cursor: Cursor = { at: 5, backwards: true };
    const { asked, read } = reader([
      { from: cursor, page: { items: [], hasMore: false } },
      { from: null, page: { items: [5, 6], hasMore: true } },
    ]);

    const { page, cursor: shown } = await seekPage(cursor, read);

    expect(asked).toEqual([cursor, null]);
    expect(page).toEqual({ items: [5, 6], hasMore: true });
    expect(pageCursors(page, shown, String)).toEqual({ nextCursor: "6" });
  });
});
