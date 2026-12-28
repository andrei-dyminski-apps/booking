import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PHOTO_FILES, PhotoFailure, PhotoStatus } from "@repo/contracts";
import { RealtimeService } from "../../realtime/realtime.service";
import { UnreadService } from "../../unread/unread.service";
import { objectPrefixOf, uploadKey, variantKey } from "../domain/photo-keys";
import { MAX_PHOTO_ATTEMPTS } from "../domain/photo-policy";
import { PhotoStorageError } from "../domain/photo.errors";
import {
  PhotoRepository,
  type DueDeletion,
  type OwnedPhoto,
  type PhotoInProgress,
} from "../infrastructure/photo.repository";
import type { PublicOf } from "../../common/testing/public-of.fakes";
import { PhotoProcessingService } from "./photo-processing.service";
import { PhotoJobs } from "./ports/photo-jobs";
import { PhotoStorage, type StoredObject } from "./ports/photo-storage";

const PHOTO_ID = "0b6f7f6e-2f4c-4a52-9a5e-8f1f6d2c3b4a";
const LISTING_ID = "6d0f2c1e-1a2b-4c3d-8e5f-9a0b1c2d3e4f";
const OWNER_ID = "7e1a3d2f-2b3c-4d5e-9f6a-0b1c2d3e4f50";

const fixture = (name: string): Buffer =>
  readFileSync(join(__dirname, "../fixtures", name));

/** A bucket in memory, which can be away. */
class FakePhotoStorage extends PhotoStorage {
  readonly enabled = true;
  readonly objects = new Map<string, Buffer>();
  away = false;

  presignUpload(): Promise<string> {
    return Promise.reject(new Error("The worker signs nothing"));
  }

  read(key: string): Promise<StoredObject | null> {
    return this.reach(() => {
      const object = this.objects.get(key);

      return object === undefined
        ? null
        : { body: Readable.from([object]), sizeBytes: object.length };
    });
  }

  write(key: string, body: Buffer): Promise<void> {
    return this.reach(() => {
      this.objects.set(key, body);
    });
  }

  remove(keys: readonly string[]): Promise<void> {
    return this.reach(() => {
      for (const key of keys) this.objects.delete(key);
    });
  }

  private reach<T>(call: () => T): Promise<T> {
    return this.away
      ? Promise.reject(new PhotoStorageError("answer", "it is away"))
      : Promise.resolve(call());
  }
}

/** One photo, uploaded and waiting for the worker. */
class FakePhotoRepository implements Pick<
  PublicOf<PhotoRepository>,
  | "beginProcessing"
  | "giveBackAttempt"
  | "complete"
  | "fail"
  | "findOwned"
  | "findStalled"
  | "removeAbandoned"
  | "findDueDeletions"
  | "forgetDeletions"
  | "postponeDeletions"
> {
  attempts = 0;
  photo: OwnedPhoto["photo"] = {
    id: PHOTO_ID,
    status: PhotoStatus.PROCESSING,
  };
  due: DueDeletion[] = [];
  stalled: string[] = [];

  beginProcessing(id: string): Promise<PhotoInProgress | null> {
    if (this.photo.status !== PhotoStatus.PROCESSING) {
      return Promise.resolve(null);
    }

    this.attempts += 1;

    return Promise.resolve({
      id,
      objectPrefix: objectPrefixOf(id),
      attempts: this.attempts,
    });
  }

  giveBackAttempt(): Promise<void> {
    this.attempts -= 1;

    return Promise.resolve();
  }

  complete(
    { id }: PhotoInProgress,
    size: { width: number; height: number; placeholder: string },
  ): Promise<boolean> {
    this.photo = { id, status: PhotoStatus.READY, ...size };

    return Promise.resolve(true);
  }

  fail({ id }: PhotoInProgress, failure: PhotoFailure): Promise<boolean> {
    this.photo = { id, status: PhotoStatus.FAILED, failure };

    return Promise.resolve(true);
  }

  findOwned(): Promise<OwnedPhoto> {
    return Promise.resolve({
      photo: this.photo,
      listingId: LISTING_ID,
      ownerId: OWNER_ID,
    });
  }

  findStalled(): Promise<string[]> {
    return Promise.resolve(this.stalled);
  }

  removeAbandoned(): Promise<number> {
    return Promise.resolve(0);
  }

  findDueDeletions(): Promise<DueDeletion[]> {
    return Promise.resolve(this.due);
  }

  forgetDeletions(deleted: readonly DueDeletion[]): Promise<void> {
    this.due = this.due.filter((due) => !deleted.includes(due));

    return Promise.resolve();
  }

  postponeDeletions(refused: readonly DueDeletion[]): Promise<void> {
    this.due = refused.map((due) => ({ ...due, attempts: due.attempts + 1 }));

    return Promise.resolve();
  }
}

describe("PhotoProcessingService", () => {
  let service: PhotoProcessingService;
  let photoStorage: FakePhotoStorage;
  let photoRepository: FakePhotoRepository;
  const realtimeService = { publish: jest.fn(() => Promise.resolve()) };
  const photoJobs = { process: jest.fn(() => Promise.resolve()) };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, "warn").mockImplementation();
    photoStorage = new FakePhotoStorage();
    photoRepository = new FakePhotoRepository();

    const moduleRef = await Test.createTestingModule({
      providers: [
        PhotoProcessingService,
        { provide: PhotoRepository, useValue: photoRepository },
        { provide: PhotoStorage, useValue: photoStorage },
        { provide: PhotoJobs, useValue: photoJobs },
        { provide: RealtimeService, useValue: realtimeService },
        {
          provide: UnreadService,
          useValue: {
            count: () =>
              Promise.resolve({
                notifications: 2,
                conversations: 1,
                revision: 7,
              }),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(PhotoProcessingService);
  });

  const upload = (name: string): void => {
    photoStorage.objects.set(uploadKey(PHOTO_ID), fixture(name));
  };

  it("writes every variant, makes the photo ready and tells its host", async () => {
    upload("gps.jpg");

    await service.process(PHOTO_ID);

    expect(photoRepository.photo).toMatchObject({
      status: PhotoStatus.READY,
      width: 1200,
      height: 800,
    });
    expect([...photoStorage.objects.keys()]).toEqual([
      uploadKey(PHOTO_ID),
      ...PHOTO_FILES.map((file) => variantKey(objectPrefixOf(PHOTO_ID), file)),
    ]);
    expect(realtimeService.publish).toHaveBeenCalledWith(OWNER_ID, {
      type: "listing.photo",
      listingId: LISTING_ID,
      photo: photoRepository.photo,
      unreadNotifications: 2,
      unreadConversations: 1,
      unreadRevision: 7,
    });
  });

  it("does nothing to a photo that is ready already", async () => {
    upload("gps.jpg");
    await service.process(PHOTO_ID);
    const { photo } = photoRepository;

    await service.process(PHOTO_ID);

    expect(photoRepository.photo).toBe(photo);
    expect(realtimeService.publish).toHaveBeenCalledTimes(1);
  });

  it("fails a file that is no picture at once, and one that is not there", async () => {
    upload("text.jpg");
    await service.process(PHOTO_ID);

    expect(photoRepository.photo).toEqual({
      id: PHOTO_ID,
      status: PhotoStatus.FAILED,
      failure: PhotoFailure.NOT_A_PICTURE,
    });

    photoRepository.photo = { id: PHOTO_ID, status: PhotoStatus.PROCESSING };
    photoStorage.objects.clear();
    await service.process(PHOTO_ID);

    expect(photoRepository.photo).toMatchObject({
      failure: PhotoFailure.UPLOAD_MISSING,
    });
  });

  it("asks for another try while the bucket is away, and holds none against the photo", async () => {
    upload("gps.jpg");
    photoStorage.away = true;

    for (let run = 0; run <= MAX_PHOTO_ATTEMPTS; run += 1) {
      await expect(service.process(PHOTO_ID)).rejects.toThrow(
        PhotoStorageError,
      );
    }

    expect(photoRepository.photo.status).toBe(PhotoStatus.PROCESSING);

    photoStorage.away = false;
    await service.process(PHOTO_ID);

    expect(photoRepository.photo.status).toBe(PhotoStatus.READY);
  });

  it("gives up a photo whose runs keep ending without a word", async () => {
    upload("gps.jpg");
    photoRepository.attempts = MAX_PHOTO_ATTEMPTS;

    await service.process(PHOTO_ID);

    expect(photoRepository.photo).toMatchObject({
      failure: PhotoFailure.PROCESSING_FAILED,
    });
  });

  it("sweeps: queues the stalled again and deletes what is due", async () => {
    photoRepository.stalled = [PHOTO_ID];
    photoRepository.due = [
      { key: "photos/gone/480.webp", availableAt: new Date(), attempts: 0 },
    ];
    photoStorage.objects.set("photos/gone/480.webp", Buffer.from("x"));

    await service.sweep();

    expect(photoJobs.process).toHaveBeenCalledWith(PHOTO_ID);
    expect(photoStorage.objects.size).toBe(0);
    expect(photoRepository.due).toEqual([]);
  });

  it("keeps what the bucket would not delete for a later sweep", async () => {
    photoRepository.due = [
      { key: "photos/gone/480.webp", availableAt: new Date(), attempts: 0 },
    ];
    photoStorage.away = true;

    await expect(service.sweep()).rejects.toThrow(PhotoStorageError);
    expect(photoRepository.due).toMatchObject([{ attempts: 1 }]);
  });
});
