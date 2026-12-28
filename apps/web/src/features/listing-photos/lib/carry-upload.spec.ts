import { describe, expect, it, vi } from "vitest";
import { carryUpload, type UploadSteps } from "./carry-upload";

const PHOTO_ID = "0b6f7f6e-2f4c-4a52-9a5e-8f1f6d2c3b4a";
const ADDRESS = "https://bucket.example/uploads/a";

const stepsWith = (steps: Partial<UploadSteps> = {}) => ({
  create: vi.fn(() =>
    Promise.resolve({
      photo: { id: PHOTO_ID, status: "PENDING" as const },
      uploadUrl: ADDRESS,
      expiresAt: "2030-01-01T00:05:00.000Z",
    }),
  ),
  send: vi.fn(() => Promise.resolve()),
  finish: vi.fn(() => Promise.resolve()),
  discard: vi.fn(() => Promise.resolve()),
  ...steps,
});

describe("carryUpload", () => {
  it("sends the file, says so, and keeps the photo", async () => {
    const steps = stepsWith();

    await carryUpload(steps, new AbortController().signal);

    expect(steps.send).toHaveBeenCalledWith(ADDRESS);
    expect(steps.finish).toHaveBeenCalledWith(PHOTO_ID);
    expect(steps.discard).not.toHaveBeenCalled();
  });

  it("takes the photo back when it is cancelled as the API is told of the file", async () => {
    const abort = new AbortController();
    const steps = stepsWith({
      finish: vi.fn(() => {
        abort.abort();

        return Promise.resolve();
      }),
    });

    await expect(carryUpload(steps, abort.signal)).rejects.toThrow();
    expect(steps.discard).toHaveBeenCalledWith(PHOTO_ID, true);
  });

  it("never tells the API of a file cancelled as its last byte went", async () => {
    const abort = new AbortController();
    const steps = stepsWith({
      send: vi.fn(() => {
        abort.abort();

        return Promise.resolve();
      }),
    });

    await expect(carryUpload(steps, abort.signal)).rejects.toThrow();
    expect(steps.finish).not.toHaveBeenCalled();
    expect(steps.discard).toHaveBeenCalledWith(PHOTO_ID, false);
  });

  it("takes the photo back when a step fails, and answers with why", async () => {
    const steps = stepsWith({
      finish: vi.fn(() => Promise.reject(new Error("The API is away"))),
    });

    await expect(
      carryUpload(steps, new AbortController().signal),
    ).rejects.toThrow("The API is away");
    expect(steps.discard).toHaveBeenCalledWith(PHOTO_ID, true);
  });

  it("has nothing to take back when no photo was given", async () => {
    const steps = stepsWith({
      create: vi.fn(() => Promise.reject(new Error("The listing is full"))),
    });

    await expect(
      carryUpload(steps, new AbortController().signal),
    ).rejects.toThrow("The listing is full");
    expect(steps.discard).not.toHaveBeenCalled();
  });
});
