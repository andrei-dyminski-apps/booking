import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureException } from "@sentry/nextjs";
import { readLatestListings } from "./read-latest-listings";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

/** Whatever becomes of the listings, the home page around them has to render. */
describe("readLatestListings", () => {
  const answer = (body: unknown, status = 200) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json(body, { status }))),
    );

  beforeEach(() => {
    vi.stubEnv("API_ORIGIN", "http://api.test");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("has none to show, and reports it, when the answer does not parse", async () => {
    answer({ items: [{ id: "from another release" }], nextCursor: null });

    await expect(readLatestListings()).resolves.toEqual([]);
    expect(captureException).toHaveBeenCalledOnce();
  });

  it("has none to show while the API refuses or is away", async () => {
    answer({ statusCode: 503, message: "Down" }, 503);
    await expect(readLatestListings()).resolves.toEqual([]);

    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("fetch failed"))),
    );
    await expect(readLatestListings()).resolves.toEqual([]);

    expect(captureException).not.toHaveBeenCalled();
  });
});
