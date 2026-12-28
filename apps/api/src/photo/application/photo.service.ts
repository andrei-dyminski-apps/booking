import { randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  type HttpException,
} from "@nestjs/common";
import {
  MAX_LISTING_PHOTOS,
  Role,
  type CreatePhotoInput,
  type ListingPhoto,
  type PhotoFile,
  type PhotoOrderInput,
  type PhotoUpload,
} from "@repo/contracts";
import { addSeconds } from "date-fns";
import type { AuthenticatedUser } from "../../auth/auth.types";
import { ownsOrIsAdmin } from "../../auth/ownership";
import { apiException } from "../../common/api-exception";
import { listingNotFound } from "../../listing/listing-not-found";
import { uploadKey, variantKey } from "../domain/photo-keys";
import { UPLOAD_LIFETIME_SECONDS } from "../domain/photo-policy";
import {
  PhotoLimitError,
  PhotoListingNotFoundError,
  PhotoOrderOutdatedError,
} from "../domain/photo.errors";
import { PhotoRepository } from "../infrastructure/photo.repository";
import { PhotoJobs } from "./ports/photo-jobs";
import { PhotoStorage, type StoredObject } from "./ports/photo-storage";

/**
 * The host's half: where to upload, that it is uploaded, the order, and removing one. A
 * listing or a photo of somebody else's is a `404`, not a `403`: these routes serve the edit
 * form, which `GET /listings/:id/edit` answers the same way, and a photo still being
 * prepared is nothing a stranger could have found.
 */
@Injectable()
export class PhotoService {
  constructor(
    private readonly photoRepository: PhotoRepository,
    private readonly photoStorage: PhotoStorage,
    private readonly photoJobs: PhotoJobs,
  ) {}

  async create(
    listingId: string,
    { contentType, sizeBytes }: CreatePhotoInput,
    user: AuthenticatedUser,
  ): Promise<PhotoUpload> {
    if (!this.photoStorage.enabled) {
      throw apiException(
        ServiceUnavailableException,
        "PHOTOS_NOT_CONFIGURED",
        "Photos are not configured on this API",
      );
    }

    // Signed before the row is written: signing asks nobody anything, and a listing never
    // holds a photo whose address was not given out.
    const photoId = randomUUID();
    const expiresAt = addSeconds(new Date(), UPLOAD_LIFETIME_SECONDS);
    const uploadUrl = await this.photoStorage.presignUpload(
      uploadKey(photoId),
      { contentType, sizeBytes },
      UPLOAD_LIFETIME_SECONDS,
    );

    try {
      const photo = await this.photoRepository.create(
        photoId,
        listingId,
        ownerScope(user),
      );

      return { photo, uploadUrl, expiresAt: expiresAt.toISOString() };
    } catch (error) {
      if (error instanceof PhotoLimitError) {
        throw apiException(
          ForbiddenException,
          "PHOTO_LIMIT_REACHED",
          `A listing may have at most ${String(MAX_LISTING_PHOTOS)} photos`,
          { maximum: MAX_LISTING_PHOTOS },
        );
      }

      throw this.refusalOf(error, listingId);
    }
  }

  /**
   * The file is in the bucket, the browser says; whether it is, and whether it is a
   * picture, the worker finds out. Saying it twice is saying it once.
   */
  async markUploaded(photoId: string, user: AuthenticatedUser): Promise<void> {
    await this.requireOwned(photoId, user);

    if (await this.photoRepository.markUploaded(photoId)) {
      await this.photoJobs.process(photoId);
    }
  }

  async reorder(
    listingId: string,
    { photoIds }: PhotoOrderInput,
    user: AuthenticatedUser,
  ): Promise<ListingPhoto[]> {
    try {
      return await this.photoRepository.reorder(
        listingId,
        ownerScope(user),
        photoIds,
      );
    } catch (error) {
      if (error instanceof PhotoOrderOutdatedError) {
        throw apiException(
          ConflictException,
          "PHOTO_ORDER_OUTDATED",
          "The listing's photos have changed. Reload the page to see them",
        );
      }

      throw this.refusalOf(error, listingId);
    }
  }

  async remove(photoId: string, user: AuthenticatedUser): Promise<void> {
    await this.requireOwned(photoId, user);

    if (!(await this.photoRepository.remove(photoId))) {
      throw photoNotFound(photoId);
    }
  }

  /** What a visitor is served, of a photo that is ready — of a retired listing's too. */
  async read(photoId: string, file: PhotoFile): Promise<StoredObject> {
    const objectPrefix = await this.photoRepository.findObjectPrefix(photoId);
    const object =
      objectPrefix === null
        ? null
        : await this.photoStorage.read(variantKey(objectPrefix, file));

    if (object === null) throw photoNotFound(photoId);

    return object;
  }

  private async requireOwned(
    photoId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    const owned = await this.photoRepository.findOwned(photoId);

    if (owned === null || !ownsOrIsAdmin(user, owned.ownerId)) {
      throw photoNotFound(photoId);
    }
  }

  private refusalOf(error: unknown, listingId: string): unknown {
    return error instanceof PhotoListingNotFoundError
      ? listingNotFound(listingId)
      : error;
  }
}

/** An admin changes any listing's photos, a user their own: the repository's scope. */
function ownerScope(user: AuthenticatedUser): string | undefined {
  return user.role === Role.ADMIN ? undefined : user.id;
}

function photoNotFound(photoId: string): HttpException {
  return apiException(
    NotFoundException,
    "PHOTO_NOT_FOUND",
    `Photo ${photoId} not found`,
  );
}
