import { readdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
  readPhotoIndex,
  writePhotoIndex,
  type PhotoIndex,
} from "../prisma/seed/photo-index";
import { photoSources, type PhotoSource } from "../prisma/seed/photos";
import type { PhotoStorage } from "../src/photo/application/ports/photo-storage";
import { seedObjectPrefix, variantKey } from "../src/photo/domain/photo-keys";
import {
  preparePhoto,
  type PreparedPhoto,
} from "../src/photo/infrastructure/prepare-photo";
import { photoStorage } from "../src/photo/infrastructure/s3-photo.storage";

/**
 * Puts the demo's pictures (`prisma/seed/photos.ts`) into the bucket the `STORAGE_*`
 * variables name: each is read from the folder given and goes through the worker's own code
 * into `photos/seed-…`. Needed once per bucket, before `db:seed`, which writes the rows that
 * name them; a picture already there is skipped, so a run cut short is simply run again.
 */

const AT_ONCE = 4;

/** Where the command is typed, while pnpm runs the script in the package. */
const ROOT = resolve(__dirname, "../../..");

const USAGE = "Usage: pnpm photos:seed <folder with the pictures>";

/**
 * Where each file of the folder is, by the name Unsplash gave it. Folders inside it and a
 * number before the name (`01_…`) are for whoever sorts the pictures by hand.
 */
async function filesOf(folder: string): Promise<Map<string, string>> {
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  });

  return new Map(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) => [
        basename(entry.name).replace(/^\d+_/, ""),
        join(entry.parentPath, entry.name),
      ]),
  );
}

/** Names the file in what goes wrong with it: a run goes no further until it is replaced. */
async function prepare(path: string): Promise<PreparedPhoto> {
  try {
    return await preparePhoto(await readFile(path));
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);

    throw new Error(`${path}: ${reason}`, { cause });
  }
}

/** Answers with what the index says of the picture, once all of it is in the bucket. */
async function put(
  storage: PhotoStorage,
  source: PhotoSource,
  path: string,
): Promise<PhotoIndex[string] & { name: string }> {
  const { variants, ...measured } = await prepare(path);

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

async function main(folder: string | undefined): Promise<void> {
  if (folder === undefined) throw new Error(USAGE);

  const storage = photoStorage();

  if (!storage.enabled) {
    throw new Error("No bucket: set the STORAGE_* variables of .env.example");
  }

  const index: PhotoIndex = await readPhotoIndex(storage);
  const missing = photoSources.filter(({ name }) => !(name in index));

  console.log(
    `Pictures of the demo: ${String(photoSources.length)}, to put in the bucket: ${String(missing.length)}`,
  );

  const files =
    missing.length === 0
      ? new Map<string, string>()
      : await filesOf(resolve(ROOT, folder));
  const work = missing.flatMap((source) => {
    const path = files.get(source.file);

    return path === undefined ? [] : [{ source, path }];
  });

  if (work.length < missing.length) {
    const absent = missing.filter(({ file }) => !files.has(file));

    throw new Error(
      `Not in ${folder}: ${absent.map(({ file }) => file).join(", ")}`,
    );
  }

  for (let done = 0; done < work.length; done += AT_ONCE) {
    const batch = work.slice(done, done + AT_ONCE);

    for (const { name, ...measured } of await Promise.all(
      batch.map(({ source, path }) => put(storage, source, path)),
    )) {
      index[name] = measured;
    }

    // After every batch: what a run cut short has done is not done again.
    await writePhotoIndex(storage, index);
    console.log(`${String(done + batch.length)} of ${String(missing.length)}`);
  }

  console.log("Done. `pnpm db:seed` writes the rows that show them.");
}

void main(process.argv[2]).catch((error: unknown) => {
  console.error(error);
  console.error(
    "Run it again: it goes on from the pictures it has not put yet.",
  );
  process.exit(1);
});
