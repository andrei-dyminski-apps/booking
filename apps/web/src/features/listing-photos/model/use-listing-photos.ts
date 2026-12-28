import { useEffect, useRef, useState } from "react";
import {
  createPhotoSchema,
  MAX_LISTING_PHOTOS,
  type ListingPhoto,
} from "@repo/contracts";
import { useLatest } from "@repo/ui/hooks/use-latest";
import { listingsApi, photosApi } from "#shared/api";
import { useServerEvents } from "#shared/lib";
import {
  orderPhotosAction,
  publishPhotosAction,
  removePhotoAction,
} from "../api/photo-actions";
import { carryUpload } from "../lib/carry-upload";
import { becameReady, reordered } from "../lib/photo-order";
import { awaitedOf, pollDelay } from "../lib/photo-polling";
import { PhotoReads } from "../lib/photo-reads";
import { sendFile } from "../lib/send-file";
import { uploadRefusal } from "../lib/upload-refusal";
import { withSession } from "../lib/with-session";

/** How many files travel to the bucket at once; the rest wait for a place. */
const AT_ONCE = 3;

/**
 * A file on its way to being a photo. It is a tile of its own until the API has given it a
 * photo (`photoId`), then the progress of that photo's tile, then nothing.
 */
export type Upload = {
  key: number;
  name: string;
  photoId: string | null;
  state: "waiting" | "sending" | "failed";
  /** From 0 to 1. */
  progress: number;
  /** Why it failed, in the visitor's words. */
  refusal: string | null;
  /** `false` for a file no second try would get through. */
  retryable: boolean;
};

/**
 * The photos of a listing as its edit screen works on them: the rows the page was drawn
 * with, then whatever this tab does and the stream reports. The state is this hook's from
 * there on — an upload outlives any render of the page — so a gap in the stream, and a photo
 * the stream says nothing of, is closed by reading the photos again rather than by
 * refreshing the page.
 */
export function useListingPhotos(listingId: string, initial: ListingPhoto[]) {
  const [photos, setPhotos] = useState(initial);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const files = useRef(new Map<number, File>());
  const aborts = useRef(new Map<number, AbortController>());
  const waiting = useRef<number[]>([]);
  const sending = useRef(0);
  const nextKey = useRef(0);
  // Photos are created one after another, so they stand in the order they were chosen in
  // though their files travel side by side.
  const created = useRef<Promise<unknown>>(Promise.resolve());
  const [reads] = useState(() => new PhotoReads());
  const shown = useLatest(photos);

  const change = (update: (current: ListingPhoto[]) => ListingPhoto[]) => {
    reads.changed();
    setPhotos(update);
  };

  const patch = (key: number, fields: Partial<Upload>) => {
    setUploads((current) =>
      current.map((upload) =>
        upload.key === key ? { ...upload, ...fields } : upload,
      ),
    );
  };

  const forget = (key: number) => {
    files.current.delete(key);
    aborts.current.delete(key);
    setUploads((current) => current.filter((upload) => upload.key !== key));
  };

  /** Nothing is lost but time when it does not get through: the cached row expires. */
  const publish = () => {
    void withSession(() => publishPhotosAction(listingId)).catch(
      () => undefined,
    );
  };

  const reread = async (): Promise<ListingPhoto[] | null> => {
    try {
      const { photos: now } = await reads.latest(() =>
        listingsApi.editable(listingId),
      );

      if (becameReady(shown.current, now)) publish();

      setPhotos(now);

      return now;
    } catch {
      // The next `sync` of the stream asks again; what is on the screen stays until then.
      return null;
    }
  };

  const latestReread = useLatest(reread);
  const awaited = awaitedOf(
    photos,
    new Set(uploads.map(({ photoId }) => photoId)),
  );

  useEffect(() => {
    if (awaited === null) return;

    const since = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    let over = false;

    const wait = () => {
      timer = setTimeout(
        () => {
          void latestReread.current().then(() => {
            if (!over) wait();
          });
        },
        pollDelay(awaited, Date.now() - since),
      );
    };

    wait();

    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [awaited, latestReread]);

  useServerEvents((event) => {
    // The first one too: a photo may have become ready between the render and the stream.
    if (event.type === "sync") {
      void reread();

      return;
    }

    if (event.type !== "listing.photo" || event.listingId !== listingId) return;

    const { photo } = event;

    change((current) =>
      current.map((each) => (each.id === photo.id ? photo : each)),
    );

    if (photo.status === "READY") publish();
  });

  const removed = (photoId: string): Promise<string | null> =>
    reads.write(() =>
      withSession(() => removePhotoAction(listingId, photoId)).then(
        (errors) => errors.message,
        () => LOST,
      ),
    );

  /** A photo whose upload was cancelled or failed: it leaves nothing behind. */
  const discard = async (photoId: string, told: boolean) => {
    change((current) => current.filter(({ id }) => id !== photoId));

    // Nobody was told of it but this tab, and what cannot be removed now, the API's sweep
    // removes within the hour.
    if (!told) {
      void reads.write(() => photosApi.remove(photoId)).catch(() => undefined);

      return;
    }

    // The API may be preparing it already, and then only a removal keeps it from visitors.
    const refused = await removed(photoId);

    if (refused === null) return;

    setMessage(refused);
    await reread();
  };

  const send = async (key: number, file: File) => {
    const abort = new AbortController();

    aborts.current.set(key, abort);
    patch(key, { state: "sending", progress: 0, refusal: null });

    const create = async () => {
      const turn = created.current.then(() => {
        abort.signal.throwIfAborted();

        return photosApi.create(listingId, parsedFile(file));
      });

      created.current = turn.catch(() => undefined);

      const upload = await turn;
      const { photo } = upload;

      // Replaced rather than added if a read in between has brought it already.
      change((current) => [
        ...current.filter(({ id }) => id !== photo.id),
        photo,
      ]);
      patch(key, { photoId: photo.id });

      return upload;
    };

    try {
      await carryUpload(
        {
          create,
          send: (uploadUrl) =>
            sendFile(uploadUrl, file, {
              onProgress: (progress) => patch(key, { progress }),
              signal: abort.signal,
            }),
          finish: (photoId) => {
            // Said before it is asked for: the stream may report the photo ready first.
            change((current) =>
              current.map((each) =>
                each.id === photoId
                  ? { id: each.id, status: "PROCESSING" }
                  : each,
              ),
            );

            return reads.write(() => photosApi.uploaded(photoId));
          },
          discard,
        },
        abort.signal,
      );
      forget(key);
    } catch (error) {
      if (abort.signal.aborted) forget(key);
      else
        patch(key, {
          state: "failed",
          photoId: null,
          refusal: uploadRefusal(error),
        });
    }
  };

  const pump = () => {
    while (sending.current < AT_ONCE) {
      const key = waiting.current.shift();

      if (key === undefined) return;

      const file = files.current.get(key);

      if (file === undefined) continue;

      sending.current += 1;
      void send(key, file).finally(() => {
        sending.current -= 1;
        pump();
      });
    }
  };

  const add = (chosen: readonly File[]) => {
    // A failed upload holds no place; one that waits will take one.
    let room =
      MAX_LISTING_PHOTOS -
      photos.length -
      uploads.filter(
        ({ photoId, state }) => photoId === null && state !== "failed",
      ).length;

    const added = chosen.map((file): Upload => {
      const key = nextKey.current++;
      const refusal = refusalOf(file);
      const placed = refusal === null && room > 0;

      files.current.set(key, file);

      if (placed) {
        room -= 1;
        waiting.current.push(key);
      }

      return {
        key,
        name: file.name,
        photoId: null,
        state: placed ? "waiting" : "failed",
        progress: 0,
        refusal:
          refusal ??
          (placed
            ? null
            : `A listing holds at most ${String(MAX_LISTING_PHOTOS)} photos.`),
        retryable: refusal === null,
      };
    });

    setUploads((current) => [...current, ...added]);
    pump();
  };

  const retry = (key: number) => {
    patch(key, { state: "waiting", refusal: null });
    waiting.current.push(key);
    pump();
  };

  /** Stops an upload, or puts away one that failed. */
  const dismiss = (key: number) => {
    const abort = aborts.current.get(key);

    waiting.current = waiting.current.filter((each) => each !== key);
    // One under way cleans up after itself once it has stopped.
    abort?.abort();
    if (abort === undefined || !isUnderWay(uploads, key)) forget(key);
  };

  const order = async (wanted: ListingPhoto[]) => {
    const ids = wanted.map(({ id }) => id);

    setMessage(null);
    change(() => wanted);

    const save = (photoIds: string[]) =>
      reads.write(() =>
        withSession(() => orderPhotosAction(listingId, photoIds)).catch(lost),
      );

    let result = await save(ids);

    // Another tab added a photo or removed one: the same wish, over what there is now.
    if ("outdated" in result) {
      const now = await reread();

      if (now !== null) {
        const again = reordered(now, ids);

        change(() => again);
        result = await save(again.map(({ id }) => id));
      }
    }

    if ("photos" in result) return;

    setMessage(
      "message" in result
        ? result.message
        : "The photos have changed. Check their order and try again.",
    );
    await reread();
  };

  const remove = async (photoId: string): Promise<string | null> => {
    const refused = await removed(photoId);

    if (refused === null) {
      change((current) => current.filter(({ id }) => id !== photoId));
    }

    return refused;
  };

  return { photos, uploads, message, add, retry, dismiss, order, remove };
}

const LOST = "The connection was lost. Try again.";

/** An action the browser could not reach: the call itself is what rejects. */
function lost(): { message: string } {
  return { message: LOST };
}

function isUnderWay(uploads: readonly Upload[], key: number): boolean {
  return uploads.some(
    (upload) => upload.key === key && upload.state === "sending",
  );
}

function parsedFile(file: File) {
  return createPhotoSchema.parse({
    contentType: file.type,
    sizeBytes: file.size,
  });
}

/** What the contract has against the file, before a byte of it is sent. */
function refusalOf(file: File): string | null {
  const { error } = createPhotoSchema.safeParse({
    contentType: file.type,
    sizeBytes: file.size,
  });

  return error?.issues[0]?.message ?? null;
}
