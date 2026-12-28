import { setTimeout as sleep } from "node:timers/promises";
import {
  readPhotoIndex,
  writePhotoIndex,
  type PhotoIndex,
} from "../prisma/seed/photo-index";
import { photoSources, type PhotoSource } from "../prisma/seed/photos";
import type { PhotoStorage } from "../src/photo/application/ports/photo-storage";
import { seedObjectPrefix, variantKey } from "../src/photo/domain/photo-keys";
import { preparePhoto } from "../src/photo/infrastructure/prepare-photo";
import { photoStorage } from "../src/photo/infrastructure/s3-photo.storage";

/**
 * Puts the demo's pictures (`prisma/seed/photos.ts`) into the bucket the `STORAGE_*`
 * variables name: each is downloaded from its source and goes through the worker's own code
 * into `photos/seed-…`. Needed once per bucket, before `db:seed`, which writes the rows that
 * name them; a picture already there is skipped, so a run cut short is simply run again.
 */

/** Wikimedia asks automated clients to name themselves and to keep to a few connections. */
const USER_AGENT = "demo-photo-seed/1.0";
const AT_ONCE = 4;

const DOWNLOAD_TIMEOUT_MS = 60_000;
const TRIES = 4;

async function download({ name, url }: PhotoSource): Promise<Buffer> {
  for (let attempt = 1; ; attempt += 1) {
    const outcome = await tryDownload(url);

    if ("file" in outcome) return outcome.file;

    if (attempt === TRIES || !outcome.again)
      throw new Error(`${name}: ${url} ${outcome.reason}`);

    await sleep(attempt * 5_000);
  }
}

/** A connection cut or timed out, in the body too, is as worth another try as a 429. */
async function tryDownload(
  url: string,
): Promise<{ file: Buffer } | { reason: string; again: boolean }> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });

    if (response.ok) return { file: Buffer.from(await response.arrayBuffer()) };

    await response.body?.cancel();

    return {
      reason: `answered ${String(response.status)}`,
      again: response.status >= 500 || response.status === 429,
    };
  } catch (error) {
    return { reason: `failed: ${String(error)}`, again: true };
  }
}

/** Answers with what the index says of the picture, once all of it is in the bucket. */
async function put(
  storage: PhotoStorage,
  source: PhotoSource,
): Promise<PhotoIndex[string] & { name: string }> {
  const { variants, ...measured } = await preparePhoto(await download(source));

  await Promise.all(
    variants.map(({ file, contentType, body }) =>
      storage.write(
        variantKey(seedObjectPrefix(source.name), file),
        body,
        contentType,
      ),
    ),
  );

  return { name: source.name, ...measured };
}

async function main(): Promise<void> {
  const storage = photoStorage();

  if (!storage.enabled) {
    throw new Error("No bucket: set the STORAGE_* variables of .env.example");
  }

  const index: PhotoIndex = await readPhotoIndex(storage);
  const missing = photoSources.filter(({ name }) => !(name in index));

  console.log(
    `Pictures of the demo: ${String(photoSources.length)}, to put in the bucket: ${String(missing.length)}`,
  );

  for (let done = 0; done < missing.length; done += AT_ONCE) {
    const batch = missing.slice(done, done + AT_ONCE);

    for (const { name, ...measured } of await Promise.all(
      batch.map((source) => put(storage, source)),
    )) {
      index[name] = measured;
    }

    // After every batch: what a run cut short has done is not done again.
    await writePhotoIndex(storage, index);
    console.log(`${String(done + batch.length)} of ${String(missing.length)}`);
  }

  console.log("Done. `pnpm db:seed` writes the rows that show them.");
}

void main().catch((error: unknown) => {
  console.error(error);
  console.error(
    "Run it again: it goes on from the pictures it has not put yet.",
  );
  process.exit(1);
});
