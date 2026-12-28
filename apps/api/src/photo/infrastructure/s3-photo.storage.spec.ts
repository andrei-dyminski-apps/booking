import { createServer, type Server, type Socket } from "node:net";
import { buffer } from "node:stream/consumers";
import { PhotoStorageError } from "../domain/photo.errors";
import { S3PhotoStorage } from "./s3-photo.storage";

/**
 * A bucket that takes the connection and then falls silent, which is no error of any kind to
 * a client that does not count the time. Everything else about the adapter is proved against
 * a real store by `photo.e2e-spec.ts`.
 */
describe("S3PhotoStorage before a bucket that falls silent", () => {
  let server: Server;
  let photoStorage: S3PhotoStorage;
  const sockets = new Set<Socket>();
  /** What it says of an answer before it stops. */
  let said = "";

  beforeEach(async () => {
    said = "";
    server = createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => undefined);
      socket.once("data", () => socket.write(said));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (address === null || typeof address === "string") {
      throw new Error("The server has no port");
    }

    photoStorage = new S3PhotoStorage(
      {
        bucket: "photos",
        region: "us-east-1",
        accessKeyId: "key",
        secretAccessKey: "secret",
        endpoint: `http://127.0.0.1:${String(address.port)}`,
      },
      { connectionMs: 200, answerMs: 200, silenceMs: 200 },
    );
  });

  afterEach(async () => {
    for (const socket of sockets) socket.destroy();

    sockets.clear();
    await new Promise((resolve) => server.close(resolve));
  });

  it("gives up a read, a write and a deletion it never answers", async () => {
    await expect(photoStorage.read("photos/a/480.webp")).rejects.toThrow(
      PhotoStorageError,
    );
    await expect(
      photoStorage.write("photos/a/480.webp", Buffer.from("x"), "image/webp"),
    ).rejects.toThrow(PhotoStorageError);
    await expect(photoStorage.remove(["photos/a/480.webp"])).rejects.toThrow(
      PhotoStorageError,
    );
  }, 15_000);

  it("ends a file that stops halfway with an error", async () => {
    said = "HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\nhalf";

    const object = await photoStorage.read("uploads/a");

    if (object === null) throw new Error("The object is missing");

    await expect(buffer(object.body)).rejects.toThrow();
  });
});
