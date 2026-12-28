import { beforeEach, describe, expect, it, vi } from "vitest";
import { withSession } from "./with-session";

const { refreshSession } = vi.hoisted(() => ({
  refreshSession: vi.fn<() => Promise<boolean>>(),
}));

vi.mock("#shared/api", () => ({ refreshSession }));

const rejected = new Error("An unexpected response was received");

describe("withSession", () => {
  beforeEach(() => {
    refreshSession.mockReset();
  });

  it("renews the session and calls again when the access token has lapsed", async () => {
    const action = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(rejected)
      .mockResolvedValueOnce("removed");

    refreshSession.mockResolvedValue(true);

    await expect(withSession(action)).resolves.toBe("removed");
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("does not call again without a session to renew", async () => {
    const action = vi.fn<() => Promise<string>>().mockRejectedValue(rejected);

    refreshSession.mockResolvedValue(false);

    await expect(withSession(action)).rejects.toBe(rejected);
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("gives up after the second rejection, and spends no rotation on an answer", async () => {
    const action = vi.fn<() => Promise<string>>().mockRejectedValue(rejected);

    refreshSession.mockResolvedValue(true);

    await expect(withSession(action)).rejects.toBe(rejected);
    expect(action).toHaveBeenCalledTimes(2);
    expect(refreshSession).toHaveBeenCalledTimes(1);

    await withSession(() => Promise.resolve("removed"));
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });
});
