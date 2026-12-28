import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REQUEST_TIMEOUT_MS } from "../config";
import { photoResponse } from "./photo-file";

const PHOTO_ID = "0b6f7f6e-2f4c-4a52-9a5e-8f1f6d2c3b4a";

const DAY_SECONDS = 24 * 60 * 60;

describe("photoResponse", () => {
  const fetchPhoto = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv("API_ORIGIN", "https://api.example.com");
    vi.stubGlobal("fetch", fetchPhoto);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchPhoto.mockReset();
  });

  it("lets the CDN keep a photo for a day at most, so a removed one is let go of", async () => {
    fetchPhoto.mockResolvedValue(
      new Response("photo", { headers: { "content-type": "image/webp" } }),
    );

    const response = await photoResponse(PHOTO_ID, "960.webp", null);
    const kept = response.headers.get("cache-control") ?? "";

    expect(Number(/s-maxage=(\d+)/.exec(kept)?.[1])).toBeLessThanOrEqual(
      DAY_SECONDS,
    );
    // Served past its day while a new one is asked for, it would outlive its removal.
    expect(kept).not.toContain("stale-while-revalidate");
    expect(response.headers.get("content-type")).toBe("image/webp");
    await expect(response.text()).resolves.toBe("photo");
  });

  it("gives a refusal and an API that is away no lifetime", async () => {
    fetchPhoto.mockResolvedValueOnce(
      new Response("{}", {
        status: 404,
        headers: { "cache-control": "public, max-age=60" },
      }),
    );
    fetchPhoto.mockRejectedValueOnce(new TypeError("fetch failed"));

    const missing = await photoResponse(PHOTO_ID, "960.webp", null);
    const away = await photoResponse(PHOTO_ID, "960.webp", null);

    expect([missing.status, away.status]).toEqual([404, 502]);
    expect(missing.headers.get("cache-control")).toBeNull();
    expect(away.headers.get("cache-control")).toBeNull();
  });

  it("gives up on an API that does not answer, and never on a photo under way", async () => {
    vi.useFakeTimers();

    try {
      const signals: (AbortSignal | null | undefined)[] = [];

      fetchPhoto.mockImplementationOnce((_, init) => {
        signals.push(init?.signal);

        return Promise.resolve(new Response("photo"));
      });
      fetchPhoto.mockImplementationOnce(
        (_, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      );

      await photoResponse(PHOTO_ID, "1600.webp", null);
      const silent = photoResponse(PHOTO_ID, "1600.webp", null);

      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);

      expect(signals.map((signal) => signal?.aborted)).toEqual([false]);
      expect((await silent).status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });
});
