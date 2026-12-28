import type { PhotoFailure } from "@repo/contracts";

/** Nothing can be made of the file, now or on another try; `failure` is what its host is told. */
export class UnusablePhotoError extends Error {
  constructor(
    readonly failure: PhotoFailure,
    options?: ErrorOptions,
  ) {
    super(`The photo is unusable: ${failure}`, options);
    this.name = "UnusablePhotoError";
  }
}

/** The bucket did not answer, or refused: the photo is not at fault, and the work can wait. */
export class PhotoStorageError extends Error {
  constructor(action: string, cause: unknown) {
    super(`The photo storage could not ${action}: ${String(cause)}`, { cause });
    this.name = "PhotoStorageError";
  }
}

/** The listing is not there, is retired, or is not the caller's to change. */
export class PhotoListingNotFoundError extends Error {}

export class PhotoLimitError extends Error {}

/** The order named does not hold exactly the photos the listing has. */
export class PhotoOrderOutdatedError extends Error {}
