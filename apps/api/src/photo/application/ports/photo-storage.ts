import type { Readable } from "node:stream";
import type { PhotoContentType } from "@repo/contracts";

export type StoredObject = { body: Readable; sizeBytes: number | undefined };

/**
 * The bucket the photos live in, a seam because it is an external service: an S3 one
 * deployed, a container of the same API locally, and none at all where it is not
 * configured. Every method throws `PhotoStorageError` when the bucket does not answer.
 */
export abstract class PhotoStorage {
  /** `false` without a bucket: no photo can be uploaded, and there is nothing to serve. */
  abstract readonly enabled: boolean;

  /**
   * An address the browser may `PUT` one object to, with exactly this type and length
   * signed into it: the bucket refuses anything else.
   */
  abstract presignUpload(
    key: string,
    file: { contentType: PhotoContentType; sizeBytes: number },
    lifetimeSeconds: number,
  ): Promise<string>;

  /** `null` for an object that is not there. */
  abstract read(key: string): Promise<StoredObject | null>;

  abstract write(key: string, body: Buffer, contentType: string): Promise<void>;

  /** One already gone counts as removed. */
  abstract remove(keys: readonly string[]): Promise<void>;
}
