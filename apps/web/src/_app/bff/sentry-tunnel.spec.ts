import { NextRequest } from "next/server";
import { handleTunnelRequest } from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forwardSentryEnvelope } from "./sentry-tunnel";

vi.mock("@sentry/nextjs", () => ({ handleTunnelRequest: vi.fn() }));

describe("forwardSentryEnvelope", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("keeps the envelope, its length and its origin while stripping client headers", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@monitoring.example/1");
    const tunnel = vi
      .mocked(handleTunnelRequest)
      .mockResolvedValue(new Response());
    const request = new NextRequest("https://staydesk.dev/api/monitoring", {
      method: "POST",
      headers: {
        "content-length": "8",
        origin: "https://staydesk.dev",
        cookie: "session=fixture",
        referer: "https://staydesk.dev/reset-password?token=fixture",
        "x-forwarded-for": "192.0.2.1",
      },
      body: "envelope",
    });

    // Expose the request fields without the internal slots of the local Request class.
    const wrapped = new Proxy(request, {
      get: (target, key) => Reflect.get(target, key, target),
    });
    await forwardSentryEnvelope(wrapped);

    expect(tunnel).toHaveBeenCalledOnce();
    const forwarded = tunnel.mock.calls[0]?.[0];
    expect(forwarded).toBeInstanceOf(Request);
    if (!(forwarded instanceof Request)) throw new Error("Expected a request");

    expect(forwarded.url).toBe(request.url);
    expect(forwarded.method).toBe("POST");
    expect(Object.fromEntries(forwarded.headers)).toEqual({
      "content-length": "8",
      origin: "https://staydesk.dev",
    });
    expect(await forwarded.text()).toBe("envelope");
  });

  it("returns 404 when Sentry is disabled", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");

    const response = await forwardSentryEnvelope(
      new Request("https://staydesk.dev/api/monitoring"),
    );

    expect(response.status).toBe(404);
    expect(handleTunnelRequest).not.toHaveBeenCalled();
  });
});
