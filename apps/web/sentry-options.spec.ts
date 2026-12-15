import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiResponseError } from "#shared/api";
import { sentryOptions } from "./sentry-options";

describe("Sentry API error filtering", () => {
  const event = { type: undefined };

  it("reports a gateway failure that reached neither Nest nor the BFF", () => {
    const error = new ApiResponseError(502, "API responded with 502");

    expect(sentryOptions.beforeSend(event, { originalException: error })).toBe(
      event,
    );
  });

  it.each([
    new ApiResponseError(404, "Listing not found"),
    new ApiResponseError(
      503,
      "API unavailable",
      [],
      "UNKNOWN_ERROR",
      {},
      "request-123",
    ),
  ])("omits a response already handled by the application: %s", (error) => {
    expect(
      sentryOptions.beforeSend(event, { originalException: error }),
    ).toBeNull();
  });
});

describe("Sentry environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("falls back to NODE_ENV when the variable is set but empty, as .env.example leaves it", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "");
    vi.stubEnv("NODE_ENV", "development");
    const { sentryOptions: options, sentryServerOptions } =
      await import("./sentry-options");

    expect(options.environment).toBe("development");
    expect(sentryServerOptions.tracesSampleRate).toBe(1);
  });
});
