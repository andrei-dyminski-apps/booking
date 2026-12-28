import type { Readable } from "node:stream";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { PhotoContentType } from "@repo/contracts";
import {
  PhotoStorage,
  type StoredObject,
} from "../application/ports/photo-storage";
import { PhotoStorageError } from "../domain/photo.errors";

export type StorageConfig = {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Of an S3-compatible store that is not AWS; `undefined` for AWS itself. */
  endpoint: string | undefined;
};

/** What a visitor or the worker waits for a bucket that has gone silent, per try. */
export type StorageTimeouts = {
  /** Until it is connected to. */
  connectionMs: number;
  /** Until it begins to answer. */
  answerMs: number;
  /** Between two pieces of an answer it has begun. */
  silenceMs: number;
};

const TIMEOUTS: StorageTimeouts = {
  connectionMs: 3_000,
  answerMs: 30_000,
  silenceMs: 30_000,
};

/** A private S3 bucket, or a container that speaks the same API. */
export class S3PhotoStorage extends PhotoStorage {
  readonly enabled = true;

  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(
    { bucket, region, accessKeyId, secretAccessKey, endpoint }: StorageConfig,
    { connectionMs, answerMs, silenceMs } = TIMEOUTS,
  ) {
    super();
    this.bucket = bucket;
    this.client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
      // A container answers at one address and knows no `<bucket>.` host of its own.
      ...(endpoint === undefined ? {} : { endpoint, forcePathStyle: true }),
      // Otherwise the SDK adds a checksum of its own to a presigned address, computed over
      // a body it has not seen.
      requestChecksumCalculation: "WHEN_REQUIRED",
      requestHandler: {
        connectionTimeout: connectionMs,
        requestTimeout: answerMs,
        // Without it the SDK only logs that the time is up and goes on waiting, and the one
        // photo the worker prepares at a time would hold up all the others for good.
        throwOnRequestTimeout: true,
        socketTimeout: silenceMs,
      },
    });
  }

  presignUpload(
    key: string,
    {
      contentType,
      sizeBytes,
    }: { contentType: PhotoContentType; sizeBytes: number },
    lifetimeSeconds: number,
  ): Promise<string> {
    return this.reach("sign an upload", () =>
      getSignedUrl(
        this.client,
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: sizeBytes,
        }),
        {
          expiresIn: lifetimeSeconds,
          // Neither is signed unless named, and then the address would take any file.
          signableHeaders: new Set(["content-type", "content-length"]),
        },
      ),
    );
  }

  read(key: string): Promise<StoredObject | null> {
    return this.reach(`read ${key}`, async () => {
      try {
        const { Body: body, ContentLength: sizeBytes } = await this.client.send(
          new GetObjectCommand({ Bucket: this.bucket, Key: key }),
        );

        // In Node the body is a stream of Node's; the SDK types it for every runtime.
        return body === undefined
          ? null
          : { body: body as Readable, sizeBytes };
      } catch (error) {
        if (error instanceof NoSuchKey) return null;

        throw error;
      }
    });
  }

  async write(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.reach(`write ${key}`, () =>
      this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      ),
    );
  }

  async remove(keys: readonly string[]): Promise<void> {
    if (keys.length === 0) return;

    await this.reach("delete objects", async () => {
      const { Errors: refused = [] } = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: keys.map((key) => ({ Key: key })), Quiet: true },
        }),
      );
      const [first] = refused;

      // The request succeeds even where a key does not.
      if (first !== undefined) {
        throw new Error(
          `${String(refused.length)} refused, the first ${String(first.Key)}: ${String(first.Code)}`,
        );
      }
    });
  }

  private async reach<T>(action: string, call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      throw new PhotoStorageError(action, error);
    }
  }
}

/** No bucket: the form offers no upload, so nothing below is reached but by hand. */
export class DisabledPhotoStorage extends PhotoStorage {
  readonly enabled = false;

  presignUpload(): Promise<string> {
    return this.refuse();
  }

  read(): Promise<StoredObject | null> {
    return Promise.resolve(null);
  }

  write(): Promise<void> {
    return this.refuse();
  }

  remove(): Promise<void> {
    return this.refuse();
  }

  private refuse(): Promise<never> {
    return Promise.reject(
      new PhotoStorageError("be used", "no STORAGE_* variables are set"),
    );
  }
}

/**
 * Photos are optional: with none of the four variables set there are none, and every screen
 * looks as it did without them. Some of them set is a mistake made while configuring it, and
 * stops the process at boot rather than turning photos off in silence.
 */
export function photoStorage(): PhotoStorage {
  const bucket = process.env.STORAGE_BUCKET || undefined;
  const region = process.env.STORAGE_REGION || undefined;
  const accessKeyId = process.env.STORAGE_ACCESS_KEY_ID || undefined;
  const secretAccessKey = process.env.STORAGE_SECRET_ACCESS_KEY || undefined;
  const endpoint = process.env.STORAGE_ENDPOINT || undefined;

  if (!bucket && !region && !accessKeyId && !secretAccessKey) {
    return new DisabledPhotoStorage();
  }

  if (!bucket || !region || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Set all of STORAGE_BUCKET, STORAGE_REGION, STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY, or none of them",
    );
  }

  if (endpoint !== undefined && !/^https?:\/\/[^/]+$/.test(endpoint)) {
    throw new Error(
      "STORAGE_ENDPOINT has to be an http(s) origin with no path, or empty for AWS",
    );
  }

  return new S3PhotoStorage({
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    endpoint,
  });
}
