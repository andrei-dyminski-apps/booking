import {
  PhotoFailure,
  PhotoStatus,
  type ListingPhoto,
  type ReadyPhoto,
} from "@repo/contracts";
import type {
  ListingPhoto as PhotoRow,
  Prisma,
} from "../../generated/prisma/client";

/**
 * The rows of `listing_photos` onto the contract, in a file of its own because two
 * repositories read them: this module's, and `ListingRepository`, whose listings carry
 * their cover and their photos.
 */
export const PHOTO_COLUMNS = {
  id: true,
  status: true,
  failure: true,
  width: true,
  height: true,
  placeholder: true,
} satisfies Prisma.ListingPhotoSelect;

type PhotoColumns = Pick<PhotoRow, keyof typeof PHOTO_COLUMNS>;

/** What a visitor may be shown of a listing's photos, in the host's order. */
export const READY_PHOTOS = {
  where: { status: PhotoStatus.READY },
  orderBy: { position: "asc" },
  select: PHOTO_COLUMNS,
} satisfies Prisma.Listing$photosArgs;

/** The cover alone, what a card draws. */
export const COVER = { ...READY_PHOTOS, take: 1 };

export const EVERY_PHOTO = {
  orderBy: { position: "asc" },
  select: PHOTO_COLUMNS,
} satisfies Prisma.Listing$photosArgs;

export function toListingPhoto(row: PhotoColumns): ListingPhoto {
  const { id, status } = row;

  switch (status) {
    case PhotoStatus.READY: {
      const { width, height, placeholder } = row;

      // `listing_photos_ready_is_complete` holds the row to it.
      if (width === null || height === null || placeholder === null) {
        throw new Error(`Photo ${id} is ready without its size`);
      }

      return { id, status, width, height, placeholder };
    }
    case PhotoStatus.FAILED:
      return {
        id,
        status,
        failure: row.failure ?? PhotoFailure.PROCESSING_FAILED,
      };
    case PhotoStatus.PENDING:
    case PhotoStatus.PROCESSING:
      return { id, status };
  }
}

export function toReadyPhotos(rows: readonly PhotoColumns[]): ReadyPhoto[] {
  return rows
    .map(toListingPhoto)
    .filter((photo) => photo.status === PhotoStatus.READY);
}
