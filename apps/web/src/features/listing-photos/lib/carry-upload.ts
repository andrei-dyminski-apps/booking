import type { PhotoUpload } from "@repo/contracts";

export type UploadSteps = {
  /** Asks the API for a photo and the address to send its file to. */
  create: () => Promise<PhotoUpload>;
  /** Sends the file to that address. */
  send: (uploadUrl: string) => Promise<void>;
  /** Tells the API the file is there, after which the photo is on its way to visitors. */
  finish: (photoId: string) => Promise<void>;
  /** Takes the photo back; `told` says whether `finish` had been asked for it. */
  discard: (photoId: string, told: boolean) => Promise<void>;
};

/**
 * Carries a file to being a photo, all the way or not at all: whatever step fails, and
 * whenever `signal` is aborted — during the last step too, when the file is all sent and the
 * visitor sees it is the wrong one — the photo is taken back and the reason thrown.
 */
export async function carryUpload(
  { create, send, finish, discard }: UploadSteps,
  signal: AbortSignal,
): Promise<void> {
  const { photo, uploadUrl } = await create();
  let told = false;

  try {
    signal.throwIfAborted();
    await send(uploadUrl);
    signal.throwIfAborted();
    told = true;
    await finish(photo.id);
    signal.throwIfAborted();
  } catch (error) {
    await discard(photo.id, told);

    throw error;
  }
}
