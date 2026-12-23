import { REQUEST_ID_HEADER } from "@repo/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { apiRequest } from "./http-client";
import {
  markRefreshed,
  refreshSession,
  withSessionRefreshLock,
} from "./session-refresh";

/**
 * What is worth a runner here is not "fetch got called" but the rule a reviewer cannot
 * re-check on every change: that a 401 is spent on exactly one refresh and one replay.
 * The refresh itself is `session-refresh.ts`'s and has its own spec, so here it is a mock
 * whose answer each case picks. The retry only runs in the browser, so `window` is
 * stubbed rather than left undefined the way the default node environment leaves it — a
 * plain object is enough, no `jsdom` needed, since nothing here renders.
 */

vi.mock("./session-refresh", () => ({
  markRefreshed: vi.fn(),
  refreshSession: vi.fn(),
  withSessionRefreshLock: vi.fn(
    async (task: () => Promise<unknown>) => await task(),
  ),
}));

const jsonResponse = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

beforeEach(() => {
  vi.stubGlobal("window", {});
  vi.mocked(refreshSession).mockReset();
  vi.mocked(markRefreshed).mockClear();
  vi.mocked(withSessionRefreshLock).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("apiRequest", () => {
  it("parses a 2xx answer with the schema", async () => {
    const schema = z.object({ id: z.number() });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(200, { id: 1 })),
    );

    await expect(
      apiRequest({
        method: "GET",
        path: "/things/1",
        schema,
        read: { cache: "no-store" },
      }),
    ).resolves.toEqual({ id: 1 });
  });

  it("hands z.void() the undefined a 204 carries", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );

    await expect(
      apiRequest({ method: "DELETE", path: "/things/1", schema: z.void() }),
    ).resolves.toBeUndefined();
  });

  it("reads the API's error contract off a non-2xx answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          422,
          {
            statusCode: 422,
            message: "Validation failed",
            code: "VALIDATION_FAILED",
            errors: [
              {
                path: ["email"],
                message: "Already registered",
                code: "EMAIL_ALREADY_REGISTERED",
              },
            ],
          },
          { [REQUEST_ID_HEADER]: "request-123" },
        ),
      ),
    );

    await expect(
      apiRequest({
        method: "POST",
        path: "/auth/register",
        schema: z.object({}),
        retryOnUnauthorized: false,
      }),
    ).rejects.toMatchObject({
      status: 422,
      message: "Validation failed",
      code: "VALIDATION_FAILED",
      requestId: "request-123",
      issues: [
        {
          path: ["email"],
          message: "Already registered",
          code: "EMAIL_ALREADY_REGISTERED",
        },
      ],
    });
  });

  it("falls back to the status code when the body is outside the error contract", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("not json", { status: 500 })),
    );

    await expect(
      apiRequest({
        method: "GET",
        path: "/things/1",
        schema: z.object({}),
        retryOnUnauthorized: false,
      }),
    ).rejects.toMatchObject({
      status: 500,
      message: "API responded with 500",
      code: "UNKNOWN_ERROR",
    });
  });

  it("reads a code this build does not know as unknown, keeping the sentence", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(409, {
          statusCode: 409,
          message: "A rule from a newer API",
          code: "A_RULE_FROM_A_NEWER_API",
        }),
      ),
    );

    await expect(
      apiRequest({
        method: "GET",
        path: "/things/1",
        schema: z.object({}),
        retryOnUnauthorized: false,
      }),
    ).rejects.toMatchObject({
      status: 409,
      message: "A rule from a newer API",
      code: "UNKNOWN_ERROR",
    });
  });

  it("spends a 401 on one refresh and one replay of the failed request", async () => {
    const schema = z.object({ id: z.number() });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(401, {
          statusCode: 401,
          message: "Unauthorized",
          code: "UNAUTHORIZED",
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { id: 1 }));

    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(refreshSession).mockResolvedValue(true);

    await expect(
      apiRequest({
        method: "GET",
        path: "/things/1",
        schema,
        read: { cache: "no-store" },
      }),
    ).resolves.toEqual({ id: 1 });

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 401 from a route that opted out, such as the session's own", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(401, {
        statusCode: 401,
        message: "Wrong password",
        code: "INVALID_CREDENTIALS",
      }),
    );

    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest({
        method: "POST",
        path: "/auth/login",
        schema: z.object({}),
        retryOnUnauthorized: false,
      }),
    ).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("throws the original 401 when the refresh itself fails", async () => {
    const schema = z.object({ id: z.number() });
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(401, {
        statusCode: 401,
        message: "Unauthorized",
        code: "UNAUTHORIZED",
      }),
    );

    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(refreshSession).mockResolvedValue(false);

    await expect(
      apiRequest({ method: "GET", path: "/things/1", schema }),
    ).rejects.toMatchObject({ status: 401, message: "Unauthorized" });

    // One refresh asked for, and no second attempt at the original request.
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends a request that rotates the session under the refresh lock and marks the rotation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );

    await expect(
      apiRequest({
        method: "POST",
        path: "/auth/password/change",
        schema: z.void(),
        rotatesSession: true,
      }),
    ).resolves.toBeUndefined();

    expect(withSessionRefreshLock).toHaveBeenCalledTimes(1);
    expect(markRefreshed).toHaveBeenCalledTimes(1);
  });

  it("leaves no mark when the rotating request is refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(403, {
          statusCode: 403,
          message: "The password is incorrect",
          code: "PASSWORD_INCORRECT",
        }),
      ),
    );

    await expect(
      apiRequest({
        method: "POST",
        path: "/auth/password/change",
        schema: z.void(),
        rotatesSession: true,
      }),
    ).rejects.toMatchObject({ status: 403 });

    expect(withSessionRefreshLock).toHaveBeenCalledTimes(1);
    expect(markRefreshed).not.toHaveBeenCalled();
  });

  it("sends an ordinary request without the refresh lock", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(200, { id: 1 })),
    );

    await apiRequest({
      method: "GET",
      path: "/things/1",
      schema: z.object({ id: z.number() }),
      read: { cache: "no-store" },
    });

    expect(withSessionRefreshLock).not.toHaveBeenCalled();
  });

  describe("an answer that does not parse", () => {
    const schema = z.object({ id: z.number(), city: z.string() });
    const older = { id: 1 };
    const current = { id: 1, city: "Porto" };

    const read = (options: Parameters<typeof apiRequest>[0]["read"]) =>
      apiRequest({
        method: "GET",
        path: "/things/1",
        schema,
        read: options,
      });

    const answering = (...answers: Response[]) => {
      const fetch = vi.fn();

      for (const answer of answers) fetch.mockResolvedValueOnce(answer);
      vi.stubGlobal("fetch", fetch);

      return fetch;
    };

    it("is asked for again past the cache when it may be a cached one of an older contract", async () => {
      const fetch = answering(
        jsonResponse(200, older),
        jsonResponse(200, current),
      );

      await expect(
        read({ next: { revalidate: false, tags: ["thing"] } }),
      ).resolves.toEqual(current);

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch.mock.calls[1]?.[1]).toMatchObject({ cache: "no-store" });
      expect(fetch.mock.calls[1]?.[1]).not.toHaveProperty("next");
    });

    it("throws when the API itself answers so", async () => {
      const fetch = answering(
        jsonResponse(200, older),
        jsonResponse(200, older),
      );

      await expect(
        read({ next: { revalidate: false } }),
      ).rejects.toBeInstanceOf(z.ZodError);

      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("throws at once for an uncached read", async () => {
      const fetch = answering(jsonResponse(200, older));

      await expect(read({ cache: "no-store" })).rejects.toBeInstanceOf(
        z.ZodError,
      );

      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("reports the API's refusal of the second ask", async () => {
      answering(
        jsonResponse(200, older),
        jsonResponse(404, {
          statusCode: 404,
          message: "Listing not found",
          code: "LISTING_NOT_FOUND",
        }),
      );

      await expect(read({ next: { revalidate: false } })).rejects.toMatchObject(
        { status: 404 },
      );
    });
  });
});
