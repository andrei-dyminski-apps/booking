import { buffer } from "node:stream/consumers";
import { z } from "zod";
import { readyPhotoSchema } from "@repo/contracts";
import type { PhotoStorage } from "../../src/photo/application/ports/photo-storage";
import { SEED_INDEX_KEY } from "../../src/photo/domain/photo-keys";

/**
 * The demo's pictures that are in a bucket, by name, with what a row says of each. The
 * bucket keeps it beside them, so `db:seed` writes rows for the pictures that are really
 * there — none for a bucket `photos:seed` was never run against — and asks for one object
 * to know.
 */
const photoIndexSchema = z.record(
  z.string(),
  readyPhotoSchema.pick({ width: true, height: true, placeholder: true }),
);

export type PhotoIndex = z.infer<typeof photoIndexSchema>;

export async function readPhotoIndex(
  storage: PhotoStorage,
): Promise<PhotoIndex> {
  const stored = await storage.read(SEED_INDEX_KEY);

  if (stored === null) return {};

  return photoIndexSchema.parse(
    JSON.parse((await buffer(stored.body)).toString("utf8")),
  );
}

export async function writePhotoIndex(
  storage: PhotoStorage,
  index: PhotoIndex,
): Promise<void> {
  await storage.write(
    SEED_INDEX_KEY,
    Buffer.from(JSON.stringify(index)),
    "application/json",
  );
}
