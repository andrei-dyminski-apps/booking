import { describe, expect, it, vi } from "vitest";
import { startConversationSchema } from "@repo/contracts";
import { deferSchema } from "./defer-schema";

describe("deferSchema", () => {
  it("reads the schema when it is first asked for, and once", async () => {
    const read = vi.fn(() => Promise.resolve(startConversationSchema));
    const schema = deferSchema(read);

    expect(schema.loaded()).toBeNull();
    expect(read).not.toHaveBeenCalled();

    await Promise.all([schema.load(), schema.load()]);

    expect(schema.loaded()).toBe(startConversationSchema);
    expect(read).toHaveBeenCalledOnce();
  });

  it("asks again after a download that failed", async () => {
    const read = vi
      .fn(() => Promise.resolve(startConversationSchema))
      .mockRejectedValueOnce(new Error("offline"));
    const schema = deferSchema(read);

    await expect(schema.load()).rejects.toThrow("offline");
    expect(schema.loaded()).toBeNull();

    expect(await schema.load()).toBe(startConversationSchema);
  });

  it("preloads for the check that follows, and keeps a failure to itself", async () => {
    const read = vi
      .fn(() => Promise.resolve(startConversationSchema))
      .mockRejectedValueOnce(new Error("offline"));
    const schema = deferSchema(read);

    // A rejection nobody handled would fail the run.
    schema.preload();
    await vi.waitFor(() => {
      schema.preload();
      expect(schema.loaded()).toBe(startConversationSchema);
    });

    await schema.load();
    expect(read).toHaveBeenCalledTimes(2);
  });
});
