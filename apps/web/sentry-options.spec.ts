import { describe, expect, it } from "vitest";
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
