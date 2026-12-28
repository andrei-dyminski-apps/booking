import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResponseError } from "#shared/api";
import { FileNotSentError } from "./send-file";
import { uploadRefusal } from "./upload-refusal";

const reported = vi.fn();

describe("uploadRefusal", () => {
  beforeEach(() => {
    reported.mockReset();
    vi.stubGlobal("reportError", reported);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("repeats what the API or the bucket said", () => {
    const lost = new FileNotSentError();

    expect(uploadRefusal(new ApiResponseError(403, "Too many photos"))).toBe(
      "Too many photos",
    );
    expect(uploadRefusal(lost)).toBe(lost.message);
    expect(reported).not.toHaveBeenCalled();
  });

  it("has words for an error nobody expected, and reports it", () => {
    const drift = new TypeError("The answer is not a photo");

    expect(uploadRefusal(drift)).toBe("The upload failed. Try again.");
    expect(reported).toHaveBeenCalledExactlyOnceWith(drift);
  });
});
