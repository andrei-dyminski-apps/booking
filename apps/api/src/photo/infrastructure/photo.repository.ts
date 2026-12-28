import { Injectable } from "@nestjs/common";
import {
  MAX_LISTING_PHOTOS,
  PhotoStatus,
  type ListingPhoto,
  type PhotoFailure,
  type ReadyPhoto,
} from "@repo/contracts";
import { subMinutes } from "date-fns";
import { errorText } from "../../common/job-failure";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { objectPrefixOf, removableKeys, uploadKey } from "../domain/photo-keys";
import {
  ABANDONED_AFTER_MINUTES,
  deletionRetryAt,
  STALLED_AFTER_MINUTES,
  uploadDeletableAt,
} from "../domain/photo-policy";
import {
  PhotoLimitError,
  PhotoListingNotFoundError,
  PhotoOrderOutdatedError,
} from "../domain/photo.errors";
import { PHOTO_COLUMNS, toListingPhoto } from "./photo-rows";

/** Whose photo it is and where, for the rules about who may touch it. */
export type OwnedPhoto = {
  photo: ListingPhoto;
  listingId: string;
  ownerId: string;
};

/** What a run of the worker is given; `attempts` counts this one. */
export type PhotoInProgress = {
  id: string;
  objectPrefix: string;
  attempts: number;
};

export type DueDeletion = { key: string; availableAt: Date; attempts: number };

/**
 * The photos of listings and the objects removed ones left behind.
 *
 * What decides how many photos a listing has and in which order runs under the listing's
 * row lock (`lockListing`), the lock a booking, an edit of its place and the erasure of its
 * owner take — so two tabs adding the last photo queue, and one racing the erasure is
 * either deleted by it or finds the listing retired.
 */
@Injectable()
export class PhotoRepository {
  constructor(private readonly prismaService: PrismaService) {}

  /** Given an owner, a listing of anybody else's is not there — as for its edit form. */
  async create(
    photoId: string,
    listingId: string,
    ownerId: string | undefined,
  ): Promise<ListingPhoto> {
    return this.prismaService.$transaction(async (tx) => {
      await lockListing(tx, listingId, ownerId);

      const { _count: count, _max: last } = await tx.listingPhoto.aggregate({
        where: { listingId },
        _count: true,
        _max: { position: true },
      });

      if (count >= MAX_LISTING_PHOTOS) throw new PhotoLimitError();

      const row = await tx.listingPhoto.create({
        data: {
          id: photoId,
          listingId,
          position: (last.position ?? -1) + 1,
          objectPrefix: objectPrefixOf(photoId),
        },
      });

      return toListingPhoto(row);
    });
  }

  async findOwned(photoId: string): Promise<OwnedPhoto | null> {
    const row = await this.prismaService.listingPhoto.findUnique({
      where: { id: photoId },
      select: {
        ...PHOTO_COLUMNS,
        listingId: true,
        listing: { select: { ownerId: true } },
      },
    });

    return row === null
      ? null
      : {
          photo: toListingPhoto(row),
          listingId: row.listingId,
          ownerId: row.listing.ownerId,
        };
  }

  /** Where a photo a visitor may be shown has its variants; `null` for any other. */
  async findObjectPrefix(photoId: string): Promise<string | null> {
    const row = await this.prismaService.listingPhoto.findFirst({
      where: { id: photoId, status: PhotoStatus.READY },
      select: { objectPrefix: true },
    });

    return row?.objectPrefix ?? null;
  }

  /** `true` for the one call that moved it on: a repeat finds the photo further along. */
  async markUploaded(photoId: string): Promise<boolean> {
    const { count } = await this.prismaService.listingPhoto.updateMany({
      where: { id: photoId, status: PhotoStatus.PENDING },
      data: { status: PhotoStatus.PROCESSING },
    });

    return count > 0;
  }

  async reorder(
    listingId: string,
    ownerId: string | undefined,
    photoIds: readonly string[],
  ): Promise<ListingPhoto[]> {
    return this.prismaService.$transaction(async (tx) => {
      await lockListing(tx, listingId, ownerId);

      const rows = await tx.listingPhoto.findMany({
        where: { listingId },
        select: PHOTO_COLUMNS,
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      const ordered = photoIds.flatMap((id) => byId.get(id) ?? []);

      // The ids are distinct by the contract, so equal counts are the same set.
      if (
        ordered.length !== photoIds.length ||
        ordered.length !== rows.length
      ) {
        throw new PhotoOrderOutdatedError();
      }

      // One statement: `listing_photos_position_key` is checked when it ends, not as each
      // row takes the place another still holds.
      await tx.$executeRaw`
        UPDATE listing_photos AS photo
        SET position = ordered.position - 1
        FROM unnest(${[...photoIds]}::uuid[]) WITH ORDINALITY AS ordered (id, position)
        WHERE photo.id = ordered.id
      `;

      return ordered.map(toListingPhoto);
    });
  }

  /** `false` when it was gone already. */
  async remove(photoId: string): Promise<boolean> {
    return this.prismaService.$transaction(
      async (tx) =>
        (await discardPhotos(tx, Prisma.sql`id = ${photoId}::uuid`)) > 0,
    );
  }

  /** Counts the run before it starts, so one that takes the process with it was counted. */
  async beginProcessing(photoId: string): Promise<PhotoInProgress | null> {
    const [row] = await this.prismaService.listingPhoto.updateManyAndReturn({
      where: { id: photoId, status: PhotoStatus.PROCESSING },
      data: { attempts: { increment: 1 } },
      select: { id: true, objectPrefix: true, attempts: true },
    });

    return row ?? null;
  }

  /** The bucket was away: the run says nothing about the photo. */
  async giveBackAttempt(photoId: string): Promise<void> {
    await this.prismaService.listingPhoto.updateMany({
      where: { id: photoId, attempts: { gt: 0 } },
      data: { attempts: { decrement: 1 } },
    });
  }

  /**
   * The variants are written: the photo can be shown, and its upload deleted. `false` when
   * there is no photo to show them for any more — removed while they were being made, after
   * its removal had listed what to delete — and then they are listed again.
   */
  async complete(
    { id, objectPrefix }: PhotoInProgress,
    result: Pick<ReadyPhoto, "width" | "height" | "placeholder">,
  ): Promise<boolean> {
    return this.settle(
      id,
      { status: PhotoStatus.READY, ...result },
      removableKeys(objectPrefix),
    );
  }

  async fail(
    { id, objectPrefix }: PhotoInProgress,
    failure: PhotoFailure,
  ): Promise<boolean> {
    return this.settle(
      id,
      { status: PhotoStatus.FAILED, failure },
      removableKeys(objectPrefix),
    );
  }

  private async settle(
    photoId: string,
    data: Prisma.ListingPhotoUpdateManyMutationInput,
    variants: string[],
  ): Promise<boolean> {
    return this.prismaService.$transaction(async (tx) => {
      const now = new Date();
      const [settled] = await tx.listingPhoto.updateManyAndReturn({
        where: { id: photoId, status: PhotoStatus.PROCESSING },
        data,
        select: { createdAt: true },
      });

      if (settled !== undefined) {
        await recordDeletions(tx, [
          {
            key: uploadKey(photoId),
            availableAt: uploadDeletableAt(settled.createdAt, now),
          },
        ]);

        return true;
      }

      // Settled by another run of the same job, which wrote the same objects — or gone.
      if ((await tx.listingPhoto.count({ where: { id: photoId } })) === 0) {
        await recordDeletions(
          tx,
          variants.map((key) => ({ key, availableAt: now })),
        );
      }

      return false;
    });
  }

  /** Photos whose job was lost: with Redis, or with the process that ran it. */
  async findStalled(): Promise<string[]> {
    const rows = await this.prismaService.listingPhoto.findMany({
      where: {
        status: PhotoStatus.PROCESSING,
        updatedAt: { lt: subMinutes(new Date(), STALLED_AFTER_MINUTES) },
      },
      select: { id: true },
      orderBy: { updatedAt: "asc" },
      take: 50,
    });

    return rows.map(({ id }) => id);
  }

  async removeAbandoned(): Promise<number> {
    const before = subMinutes(new Date(), ABANDONED_AFTER_MINUTES);

    return this.prismaService.$transaction((tx) =>
      discardPhotos(
        tx,
        Prisma.sql`status = 'PENDING' AND created_at < ${before}`,
      ),
    );
  }

  /** At most a thousand, what one request to the bucket may delete. */
  findDueDeletions(): Promise<DueDeletion[]> {
    return this.prismaService.photoDeletion.findMany({
      where: { availableAt: { lte: new Date() } },
      orderBy: { availableAt: "asc" },
      select: { key: true, availableAt: true, attempts: true },
      take: 1_000,
    });
  }

  /**
   * Forgets the objects just deleted — but not one listed again meanwhile, whose moment has
   * moved: a run of the worker wrote it after the bucket was told to delete it.
   */
  async forgetDeletions(deleted: readonly DueDeletion[]): Promise<void> {
    await this.prismaService.photoDeletion.deleteMany({
      where: {
        OR: deleted.map(({ key, availableAt }) => ({ key, availableAt })),
      },
    });
  }

  async postponeDeletions(
    refused: readonly DueDeletion[],
    error: unknown,
  ): Promise<void> {
    const now = new Date();

    // Those that failed as often wait as long, so there is one write per count.
    for (const attempts of new Set(refused.map((due) => due.attempts))) {
      await this.prismaService.photoDeletion.updateMany({
        where: {
          key: {
            in: refused
              .filter((due) => due.attempts === attempts)
              .map(({ key }) => key),
          },
          attempts,
        },
        data: {
          attempts: attempts + 1,
          availableAt: deletionRetryAt(attempts + 1, now),
          lastError: errorText(error),
        },
      });
    }
  }
}

/** Taken first by whatever counts, orders or adds photos — see the class. */
async function lockListing(
  tx: Prisma.TransactionClient,
  listingId: string,
  ownerId: string | undefined,
): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM listings
    WHERE id = ${listingId}::uuid AND deleted_at IS NULL
    ${ownerId === undefined ? Prisma.empty : Prisma.sql`AND owner_id = ${ownerId}::uuid`}
    FOR UPDATE
  `;

  if (rows.length === 0) throw new PhotoListingNotFoundError();
}

/**
 * Removes the photos matching `condition` — a condition over `listing_photos` — and lists
 * their objects for the sweep, in the caller's transaction: a row and its objects cannot go
 * in one. Exported for whatever removes photos with something else: the erasure of an
 * account, and the seed, which starts over.
 */
export async function discardPhotos(
  tx: Prisma.TransactionClient,
  condition: Prisma.Sql,
): Promise<number> {
  const removed = await tx.$queryRaw<
    { id: string; object_prefix: string; created_at: Date }[]
  >`
    DELETE FROM listing_photos WHERE ${condition}
    RETURNING id, object_prefix, created_at
  `;
  const now = new Date();

  await recordDeletions(
    tx,
    removed.flatMap((photo) => {
      const variants = removableKeys(photo.object_prefix);

      // A picture of the demo was never uploaded.
      if (variants.length === 0) return [];

      return [
        ...variants.map((key) => ({ key, availableAt: now })),
        {
          key: uploadKey(photo.id),
          availableAt: uploadDeletableAt(photo.created_at, now),
        },
      ];
    }),
  );

  return removed.length;
}

/** A key listed already is listed anew: its moment moves, and its failures are forgotten. */
async function recordDeletions(
  tx: Prisma.TransactionClient,
  deletions: { key: string; availableAt: Date }[],
): Promise<void> {
  if (deletions.length === 0) return;

  await tx.photoDeletion.deleteMany({
    where: { key: { in: deletions.map(({ key }) => key) } },
  });
  await tx.photoDeletion.createMany({ data: deletions, skipDuplicates: true });
}
