import { describe, expect, it } from "vitest";
import { PhotoReads } from "./photo-reads";

/** The API's side: an order that changes only when a write reaches it. */
function server(order: string) {
  const reads: (() => void)[] = [];

  return {
    order,
    reads,
    /** Answers with what is stored at the moment `reads` lets it. */
    read(): Promise<string> {
      return new Promise((resolve) => {
        reads.push(() => resolve(this.order));
      });
    },
  };
}

/** Lets every promise already settled run what waits on it. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("PhotoReads", () => {
  it("does not read an order while a new one is on its way to the API", async () => {
    const photoReads = new PhotoReads();
    const api = server("old");

    let commit = () => {};

    const write = photoReads.write(
      () =>
        new Promise<void>((resolve) => {
          commit = () => {
            api.order = "new";
            resolve();
          };
        }),
    );
    const read = photoReads.latest(() => api.read());

    await settle();
    expect(api.reads).toHaveLength(0);

    commit();
    await write;
    await settle();
    api.reads[0]?.();

    await expect(read).resolves.toBe("new");
  });

  it("asks again when a change overtook the read, or began while it waited", async () => {
    const photoReads = new PhotoReads();
    const api = server("old");
    const read = photoReads.latest(() => api.read());

    await settle();
    photoReads.changed();
    api.reads[0]?.();
    await settle();
    expect(api.reads).toHaveLength(2);

    let commit = () => {};

    const write = photoReads.write(
      () =>
        new Promise<void>((resolve) => {
          commit = resolve;
        }),
    );

    api.reads[1]?.();
    await settle();
    // The second answer is of the past too, and the third waits for the write.
    expect(api.reads).toHaveLength(2);

    api.order = "new";
    commit();
    await write;
    await settle();
    api.reads[2]?.();

    await expect(read).resolves.toBe("new");
  });

  it("reads on after a write that failed", async () => {
    const photoReads = new PhotoReads();
    const write = photoReads.write(() => Promise.reject(new Error("refused")));

    await expect(write).rejects.toThrow("refused");
    await expect(photoReads.latest(() => Promise.resolve("old"))).resolves.toBe(
      "old",
    );
  });
});
