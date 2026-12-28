import { buffer } from "node:stream/consumers";
import { Injectable, Logger } from "@nestjs/common";
import { PhotoFailure } from "@repo/contracts";
import { errorText } from "../../common/job-failure";
import { RealtimeService } from "../../realtime/realtime.service";
import { UnreadService } from "../../unread/unread.service";
import { uploadKey, variantKey } from "../domain/photo-keys";
import { MAX_PHOTO_ATTEMPTS } from "../domain/photo-policy";
import { PhotoStorageError, UnusablePhotoError } from "../domain/photo.errors";
import {
  PhotoRepository,
  type PhotoInProgress,
} from "../infrastructure/photo.repository";
import { preparePhoto } from "../infrastructure/prepare-photo";
import { PhotoJobs } from "./ports/photo-jobs";
import { PhotoStorage } from "./ports/photo-storage";

/** The worker's half: an upload made into what visitors are served, and what is left tidied. */
@Injectable()
export class PhotoProcessingService {
  private readonly logger = new Logger(PhotoProcessingService.name);

  constructor(
    private readonly photoRepository: PhotoRepository,
    private readonly photoStorage: PhotoStorage,
    private readonly photoJobs: PhotoJobs,
    private readonly realtimeService: RealtimeService,
    private readonly unreadService: UnreadService,
  ) {}

  /**
   * Safe to run again: the same upload makes the same objects at the same keys, the upload
   * is deleted only once the photo is ready, and a photo no longer being prepared is left
   * alone. Throws where another try can help — a bucket that did not answer — and says
   * nothing against the photo then.
   */
  async process(photoId: string): Promise<void> {
    const photo = await this.photoRepository.beginProcessing(photoId);

    if (photo === null) return;

    try {
      if (photo.attempts > MAX_PHOTO_ATTEMPTS) {
        throw new UnusablePhotoError(PhotoFailure.PROCESSING_FAILED);
      }

      const upload = await this.photoStorage.read(uploadKey(photoId));

      if (upload === null) {
        throw new UnusablePhotoError(PhotoFailure.UPLOAD_MISSING);
      }

      const { variants, ...result } = await preparePhoto(
        await this.readWhole(upload.body, photoId),
      );

      for (const { file, body, contentType } of variants) {
        await this.photoStorage.write(
          variantKey(photo.objectPrefix, file),
          body,
          contentType,
        );
      }

      if (await this.photoRepository.complete(photo, result)) {
        await this.announce(photoId);
      }
    } catch (error) {
      if (error instanceof UnusablePhotoError) {
        await this.fail(photo, error);

        return;
      }

      if (error instanceof PhotoStorageError) {
        await this.photoRepository.giveBackAttempt(photoId);
      }

      throw error;
    }
  }

  /**
   * What nothing else finishes, once a minute: a photo whose job was lost is queued again,
   * an upload nobody finished is removed, and the objects of removed photos are deleted.
   */
  async sweep(): Promise<void> {
    if (!this.photoStorage.enabled) return;

    for (const photoId of await this.photoRepository.findStalled()) {
      await this.photoJobs.process(photoId);
    }

    const abandoned = await this.photoRepository.removeAbandoned();

    if (abandoned > 0) {
      this.logger.log(`Removed ${String(abandoned)} photo(s) never uploaded`);
    }

    const due = await this.photoRepository.findDueDeletions();

    if (due.length === 0) return;

    try {
      await this.photoStorage.remove(due.map(({ key }) => key));
    } catch (error) {
      await this.photoRepository.postponeDeletions(due, error);

      throw error;
    }

    await this.photoRepository.forgetDeletions(due);
  }

  /** A stream cut short is the bucket's failure, not the photo's. */
  private async readWhole(
    body: NodeJS.ReadableStream,
    photoId: string,
  ): Promise<Buffer> {
    try {
      return await buffer(body);
    } catch (error) {
      throw new PhotoStorageError(`read the upload of ${photoId}`, error);
    }
  }

  private async fail(
    photo: PhotoInProgress,
    error: UnusablePhotoError,
  ): Promise<void> {
    this.logger.warn(
      `Photo ${photo.id} failed: ${error.failure}${error.cause === undefined ? "" : ` (${errorText(error.cause)})`}`,
    );

    if (await this.photoRepository.fail(photo, error.failure)) {
      await this.announce(photo.id);
    }
  }

  /**
   * Tells the host's open tabs. An admin who added the photo is told nothing: the edit form
   * goes on reading a photo that is being prepared, whoever has it open.
   */
  private async announce(photoId: string): Promise<void> {
    const owned = await this.photoRepository.findOwned(photoId);

    if (owned === null) return;

    const { photo, listingId, ownerId } = owned;
    const { notifications, conversations, revision } =
      await this.unreadService.count(ownerId);

    await this.realtimeService.publish(ownerId, {
      type: "listing.photo",
      listingId,
      photo,
      unreadNotifications: notifications,
      unreadConversations: conversations,
      unreadRevision: revision,
    });
  }
}
