import { Injectable } from "@nestjs/common";
import {
  BookingStatus,
  earliestToday,
  isStayAhead,
  NotificationType,
  sameAddress,
  weekdaySchema,
  type Weekday,
} from "@repo/contracts";
import { cents } from "../payment/domain/money";
import type {
  CreateListingInput,
  EditableListing,
  Listing,
  ListingDetail,
  ListingPricing,
  ListingQuery,
  ListingSort,
  MapBounds,
  UpdateListingInput,
} from "@repo/contracts";
import {
  holdsTheSlot,
  overlapping,
} from "../booking/infrastructure/booking-where";
import { Prisma } from "../generated/prisma/client";
import {
  afterCreatedAt,
  CREATED_AT_ORDER,
  pageItems,
  seekBounds,
  seekDirection,
  type Page,
} from "../common/paging";
import { toIsoDate } from "../common/iso-date";
import {
  lockNotificationRecipient,
  recordNotification,
  type CreatedNotification,
} from "../notification/notification.repository";
import {
  COVER,
  EVERY_PHOTO,
  READY_PHOTOS,
  toListingPhoto,
  toReadyPhotos,
} from "../photo/infrastructure/photo-rows";
import { escapeLike } from "../prisma/escape-like";
import {
  isCheckViolation,
  isPrismaError,
  PrismaErrorCode,
} from "../prisma/prisma.errors";
import { PrismaService } from "../prisma/prisma.service";
import { readListingAddress } from "./listing-address";
import {
  ListingAddressConfirmationRequiredError,
  ListingChangedError,
  ListingLocationLockedError,
  OwnerNotFoundError,
  RateUnderNonRefundablePolicyError,
} from "./listing.errors";
import { toPricing } from "./listing-pricing";
import type { CatalogueCursor } from "./catalogue-cursor";
import {
  approximateLocation,
  keepsPublishedPoint,
  type MapPoint,
} from "./domain/approximate-location";

/** The edit form's listing without what the service adds: whether photos can be uploaded. */
type StoredEditableListing = Omit<EditableListing, "photoUploads">;

export type ListingUpdate = {
  listing: Listing;
  notices: { userId: string; created: CreatedNotification }[];
};

export type ListingUpdateAccess = {
  canCorrectBookedAddress: boolean;
  includeRetired: boolean;
  ownerToNotify: string | null;
};

/**
 * Every query the module makes, and the whole of its knowledge about how a listing is
 * stored: the row shape, its projection onto the contract, and the code a read-then-write
 * can lose its race to. The service above keeps the rules and the HTTP exceptions and
 * sees neither Prisma nor a row.
 *
 * It is also where the application keeps its knowledge that a retired listing is a row
 * rather than an absence. `STILL_OFFERED` narrows every read and write here unless the
 * call says otherwise, and only an admin's do: `findEditable` without an owner, and
 * `findById` and `update` with `includeRetired`, so an admin can correct the address of a
 * retired listing whose stays still use it.
 *
 * Three queries over `listings` are written outside this file, and each says whether it
 * narrows. `BookingRepository.findByIdWithListingOwner` deliberately does not, because it
 * resolves the listing of a stay whether or not it is retired and the stay is what the
 * row was kept for; `LookupRepository.findListings` does not either, for the same reason.
 * The `FOR UPDATE` read inside `BookingRepository.create` checks `deleted_at` itself —
 * the one place the check has to be atomic.
 *
 * The traffic goes the other way here: the catalogue's date filter asks which listings
 * have no stay holding the slot, and it imports that condition from `booking-where.ts`
 * rather than restating it. A `where` is what may cross between two repositories; a row
 * mapping is not, which is why the availability of one listing is read over there and
 * only injected into `ListingService`.
 */
@Injectable()
export class ListingRepository {
  constructor(private readonly prismaService: PrismaService) {}

  /**
   * One page of the catalogue: the filters as a `where`, the keyset cursor as one more
   * condition on the same `where`, and `limit + 1` rows so the caller learns whether there
   * is a page after this one without a second `count` over the whole table.
   *
   * The ordering is the client's now, and it is still not a preference: each of the four
   * is an index the migrations create (partial on `deleted_at IS NULL`, which every read
   * of this class already narrows by) and a pair the cursor carries. `ORDER_BY`,
   * `afterCursor` and those indexes are one decision — changing one of the three means
   * changing all three.
   *
   * The cursor is the one this sort issued: the service refuses one handed back under
   * another, so `afterCursor` never has to compare a price against a timestamp.
   */
  async findPage(
    query: ListingQuery,
    cursor: CatalogueCursor | null,
  ): Promise<Page<Listing>> {
    const rows = await this.prismaService.listing.findMany({
      where: catalogueWhere(query, cursor),
      orderBy: seekOrder(query.sort, cursor?.backwards),
      take: query.limit + 1,
      include: WITH_COVER,
    });

    return {
      items: pageItems(rows, query.limit, cursor).map(toListing),
      hasMore: rows.length > query.limit,
    };
  }

  /** The owner's dashboard — every listing of theirs, unpaged and unfiltered. */
  async findByOwner(ownerId: string): Promise<Listing[]> {
    const rows = await this.prismaService.listing.findMany({
      where: { ownerId, ...STILL_OFFERED },
      orderBy: { createdAt: "desc" },
      include: WITH_COVER,
    });

    return rows.map(toListing);
  }

  async findById(
    id: string,
    { includeRetired = false } = {},
  ): Promise<Listing | null> {
    const row = await this.prismaService.listing.findFirst({
      where: { id, ...(includeRetired ? {} : STILL_OFFERED) },
      include: WITH_COVER,
    });

    return row === null ? null : toListing(row);
  }

  /**
   * `findDetailById` with the private address beside it — what the edit form reads. Given an
   * owner, a row of anybody else's is `null`, the same as one that does not exist; an admin's
   * read passes none.
   */
  async findEditable(
    id: string,
    ownerId?: string,
  ): Promise<StoredEditableListing | null> {
    const row = await this.findDetailRow(
      id,
      ownerId === undefined ? {} : { ownerId, ...STILL_OFFERED },
      EVERY_PHOTO,
    );

    if (row === null) return null;

    const retired = row.deletedAt !== null;
    const [placeLocked, ahead] = await Promise.all([
      retired ? true : hasPlaceLock(this.prismaService, id),
      staysAhead(this.prismaService, id, { lock: false }),
    ]);

    return {
      ...toListingDetail(row),
      photos: row.photos.map(toListingPhoto),
      address: readListingAddress(row.address),
      retired,
      locationLocked: placeLocked,
      addressLocked: ahead.length > 0,
    };
  }

  /**
   * The row with the exceptions to its price — what the listing's own page reads. Only the
   * date prices from the earliest today of any zone on (`earliestToday`): a night over
   * everywhere is never booked again, and the contract caps how many dates a listing may
   * price, so the ones that have passed should not count against a list the owner sees and
   * edits. Not UTC's today: tonight west of Greenwich is still sold after midnight UTC, and
   * the page has to quote it at the price `create` charges.
   */
  async findDetailById(id: string): Promise<ListingDetail | null> {
    const row = await this.findDetailRow(id, STILL_OFFERED, READY_PHOTOS);
    return row === null ? null : toListingDetail(row);
  }

  private findDetailRow(
    id: string,
    scope: Prisma.ListingWhereInput,
    photos: typeof READY_PHOTOS | typeof EVERY_PHOTO,
  ) {
    return this.prismaService.listing.findFirst({
      where: { ...scope, id },
      include: {
        weekdayPrices: true,
        datePrices: {
          where: { date: { gte: new Date(earliestToday()) } },
          orderBy: { date: "asc" },
        },
        photos,
      },
    });
  }

  /**
   * One insert, nested writes included, so a listing never exists without its prices.
   *
   * The owner's row is read `FOR KEY SHARE` first — the lock the foreign key takes anyway —
   * and refused when erased (`OwnerNotFoundError`): the erasure locks the row `FOR UPDATE`
   * and then retires the account's listings, so a listing either lands before it and is
   * retired with the rest, or waits for it and is refused.
   */
  async create(ownerId: string, input: CreateListingInput): Promise<Listing> {
    const { address, pricing, ...fields } = input;
    const location = approximateLocation(address, Math.random);

    return this.prismaService.$transaction(async (tx) => {
      const owner = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM users
        WHERE id = ${ownerId}::uuid AND deleted_at IS NULL
        FOR KEY SHARE
      `;

      if (owner.length === 0) throw new OwnerNotFoundError(ownerId);

      const row = await tx.listing.create({
        data: {
          ...fields,
          address,
          mapLatitude: location.latitude,
          mapLongitude: location.longitude,
          ownerId,
          ...(pricing === undefined ? {} : pricingRows(pricing)),
        },
        include: WITH_COVER,
      });

      return toListing(row);
    });
  }

  /**
   * `null` is the row already being gone — retired by its owner or an admin between the
   * read that authorized this update and the update itself. Retired is gone here too:
   * editing a listing nobody is offered is a write the owner has no way to see the result
   * of.
   *
   * Prices present in the input replace the whole set, past dates included. The listing
   * row is written first and inside the same transaction, and that order is the point: the
   * `UPDATE` locks the row, so two saves of the same listing's prices run one after the
   * other instead of both clearing the set and then colliding on the key as each inserts
   * its own. With prices in the input `updatedAt` is stamped explicitly, and both halves
   * hang on that stamp: given nested writes alone, Prisma issues no `UPDATE` of the row at
   * all — `@updatedAt` is left as it was and nothing is locked. Without prices there is
   * nothing to lock for, and `@updatedAt` stamps the row on its own.
   *
   * A policy or a discount saved alone meets the other half on the row, so whether the two
   * may stand together is the `CHECK`'s to say, in the statement that writes them — two
   * saves at once, one of each, cannot both pass a read made before either.
   */
  async update(
    id: string,
    input: UpdateListingInput,
    {
      canCorrectBookedAddress,
      includeRetired,
      ownerToNotify,
    }: ListingUpdateAccess,
  ): Promise<ListingUpdate | null> {
    const { address, pricing, expectedUpdatedAt, ...fields } = input;
    const editsLocation =
      address !== undefined ||
      fields.city !== undefined ||
      fields.country !== undefined;

    try {
      const update = (db: Prisma.TransactionClient, point?: MapPoint) =>
        db.listing.update({
          where: { id, ...(includeRetired ? {} : STILL_OFFERED) },
          data: {
            ...fields,
            address,
            ...(point === undefined
              ? {}
              : { mapLatitude: point.latitude, mapLongitude: point.longitude }),
            ...(pricing === undefined
              ? {}
              : { updatedAt: new Date(), ...pricingRows(pricing, true) }),
          },
          include: WITH_COVER,
        });

      if (!editsLocation && expectedUpdatedAt === undefined) {
        return {
          listing: toListing(await update(this.prismaService)),
          notices: [],
        };
      }

      // Every check reads the row under the lock the write then takes over, so another
      // save cannot land between what they read and what this one writes. Booking creation
      // takes the same listing lock before inserting its hold.
      return await this.prismaService.$transaction(async (tx) => {
        // Account erasure locks the owner before their listings. Acquire the recipient
        // lock in that order so the owner's notice can commit with the correction.
        if (address !== undefined && ownerToNotify !== null) {
          await lockNotificationRecipient(tx, ownerToNotify);
        }

        const [current] = await tx.$queryRaw<
          {
            city: string;
            country: string;
            address: Prisma.JsonValue;
            deleted_at: Date | null;
            updated_at: Date;
            map_latitude: number;
            map_longitude: number;
          }[]
        >`
          SELECT city, country, address, updated_at, deleted_at,
            map_latitude, map_longitude
          FROM listings WHERE id = ${id}::uuid
          ${includeRetired ? Prisma.empty : Prisma.sql`AND deleted_at IS NULL`}
          FOR UPDATE
        `;
        if (current === undefined) return null;

        if (
          expectedUpdatedAt !== undefined &&
          current.updated_at.getTime() !== new Date(expectedUpdatedAt).getTime()
        ) {
          throw new ListingChangedError(id);
        }

        const currentAddress = readListingAddress(current.address);
        const placeChanged =
          (fields.city !== undefined && fields.city !== current.city) ||
          (fields.country !== undefined && fields.country !== current.country);
        const addressChanged =
          address !== undefined && !sameAddress(address, currentAddress);

        if (placeChanged && (await hasPlaceLock(tx, id))) {
          throw new ListingLocationLockedError(id, "place");
        }

        const ahead = addressChanged
          ? await staysAhead(tx, id, { lock: true })
          : [];

        if (ahead.length > 0 && !canCorrectBookedAddress) {
          throw new ListingLocationLockedError(id, "address");
        }

        if (placeChanged && address === undefined) {
          throw new ListingAddressConfirmationRequiredError(id);
        }

        // An admin's change of the address alone is a correction of the same property:
        // the old address was wrong, so the stays that still read the listing — past ones
        // included — take the corrected one. A stay pinned by an earlier change keeps its
        // pin, which names an address the property really had.
        const correction = canCorrectBookedAddress && !placeChanged;

        if (placeChanged || (addressChanged && !correction)) {
          // Pin the previous address once on every stay that is no longer ahead, whatever
          // its status: hosts and admins still read a cancelled or expired one, and an
          // unpaid hold does not lock the city and the country. Stays ahead keep reading
          // the listing. Booking creation waits on this same listing lock.
          await tx.booking.updateMany({
            where: {
              listingId: id,
              completedAddress: { equals: Prisma.DbNull },
              id: { notIn: ahead.map((stay) => stay.id) },
            },
            data: {
              completedAddress: {
                ...currentAddress,
                city: current.city,
                country: current.country,
              },
            },
          });
        }

        // A new public point only when the stored one no longer covers the exact point: an
        // edit that keeps the coordinates, or nudges them within the circle, keeps it, so the
        // reads get no fresh samples of nearly the same place to average out.
        const pointMoved =
          address !== undefined &&
          !keepsPublishedPoint(
            {
              latitude: current.map_latitude,
              longitude: current.map_longitude,
            },
            currentAddress,
            address,
          );
        const listing = toListing(
          await update(
            tx,
            pointMoved ? approximateLocation(address, Math.random) : undefined,
          ),
        );
        const notices = addressChanged
          ? await recordAddressNotices(tx, listing, ahead)
          : [];

        if (addressChanged && ownerToNotify !== null) {
          const created = await recordNotification(tx, ownerToNotify, {
            type: NotificationType.LISTING_ADDRESS_CORRECTED,
            data: {
              listingId: id,
              listingTitle: listing.title,
              ...(current.deleted_at !== null ? { retired: true } : {}),
            },
          });
          if (created !== null)
            notices.push({ userId: ownerToNotify, created });
        }

        return { listing, notices };
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.RecordNotFound)) return null;

      if (isCheckViolation(error, "listings_rate_beside_refundable_policy")) {
        throw new RateUnderNonRefundablePolicyError(id);
      }

      throw error;
    }
  }

  /**
   * Stamps the row instead of removing it, so the bookings pointing at it keep naming
   * where the stay was. `false` is the same race as in `update`: another request retired
   * the listing first. `updateMany` reports that in a count rather than an exception,
   * which is the whole reason it is used for a single row — the same trade
   * `BookingRepository.delete` makes with `deleteMany`.
   */
  async softDelete(id: string): Promise<boolean> {
    const { count } = await this.prismaService.listing.updateMany({
      where: { id, ...STILL_OFFERED },
      data: { deletedAt: new Date() },
    });

    return count > 0;
  }
}

/**
 * The one condition every read of a listing shares. Spelled once so that a new query
 * cannot be written without it and a reader can see that none of them was; exported
 * because `BookingRepository` reads this table too — see the note on the class.
 */
export const STILL_OFFERED = {
  deletedAt: null,
} satisfies Prisma.ListingWhereInput;

/** What every answer about a listing carries of its photos: the one a card shows. */
const WITH_COVER = { photos: COVER } satisfies Prisma.ListingInclude;

/**
 * The catalogue's filters, the availability one included. `undefined` is how Prisma spells
 * "no condition", so an absent filter needs no branch of its own — what does need one is
 * the date window, because it is a relation subquery rather than a comparison, the map's
 * box, which may come in two halves, and the cursor, whose two comparisons are one
 * condition.
 *
 * The dates read as: no stay against this listing both holds its slot and overlaps the
 * window. The two halves come from `booking-where.ts`, so the catalogue and the check
 * that refuses a booking cannot disagree about what "taken" means.
 *
 * The cursor goes under `AND` rather than into this object, and that is not a matter of
 * shape: it narrows by the sort key, which for a price-ordered page is the same field
 * `minPriceCents`/`maxPriceCents` narrow. Spread in here, the later key would replace the earlier
 * one and every page after the first would silently drop the price filter.
 */
function catalogueWhere(
  query: ListingQuery,
  cursor: CatalogueCursor | null,
): Prisma.ListingWhereInput {
  const { city, country, from, to, bounds } = query;

  return {
    ...STILL_OFFERED,
    ownerId: query.ownerId,
    city:
      city === undefined
        ? undefined
        : { contains: escapeLike(city), mode: "insensitive" },
    country,
    capacity: { gte: query.guests },
    pricePerNightCents: { gte: query.minPriceCents, lte: query.maxPriceCents },
    ...(from !== undefined && to !== undefined
      ? {
          bookings: {
            none: { ...holdsTheSlot(new Date()), ...overlapping(from, to) },
          },
        }
      : {}),
    AND: [
      ...(bounds === undefined ? [] : [withinBounds(bounds)]),
      ...(cursor === null ? [] : [afterCursor(cursor)]),
    ],
  };
}

/**
 * The listings whose public point lies inside the map's box. The point is the approximate
 * one — what the visitor sees on that map — so the exact address never decides what a box
 * shows. A box whose west edge is east of its east edge spans the antimeridian, and its
 * longitudes are the two halves either side of it rather than an empty range.
 *
 * Under `AND` beside the cursor for the reason the cursor is there: an `OR` of the
 * antimeridian and one of the cursor would replace each other as keys of one object.
 */
function withinBounds({
  south,
  west,
  north,
  east,
}: MapBounds): Prisma.ListingWhereInput {
  return {
    mapLatitude: { gte: south, lte: north },
    ...(west <= east
      ? { mapLongitude: { gte: west, lte: east } }
      : {
          OR: [
            { mapLongitude: { gte: west } },
            { mapLongitude: { lte: east } },
          ],
        }),
  };
}

/**
 * What the catalogue is ordered by, one entry per value the contract offers.
 *
 * The tiebreaker follows the direction of the key rather than being fixed, and that is an
 * index decision rather than a matter of taste: `price ASC, id ASC` and `price DESC, id
 * DESC` are exact reverses of each other, so one btree read forwards and backwards answers
 * both — Postgres cannot read a single index backwards when the two columns disagree about
 * direction. The same is true of the pair above it, which is why `oldest` needs no index
 * of its own beside `newest`.
 */
const ORDER_BY: Record<ListingSort, Prisma.ListingOrderByWithRelationInput[]> =
  {
    ...CREATED_AT_ORDER,
    priceAsc: [{ pricePerNightCents: "asc" }, { id: "asc" }],
    priceDesc: [{ pricePerNightCents: "desc" }, { id: "desc" }],
  };

function seekOrder(
  sort: ListingSort,
  backwards?: true,
): Prisma.ListingOrderByWithRelationInput[] {
  if (!backwards) return ORDER_BY[sort];
  switch (sort) {
    case "newest":
      return ORDER_BY.oldest;
    case "oldest":
      return ORDER_BY.newest;
    case "priceAsc":
      return ORDER_BY.priceDesc;
    case "priceDesc":
      return ORDER_BY.priceAsc;
  }
}

/**
 * Everything that sorts after the cursor row under the ordering it was issued in: past the
 * key, or level with it and past the id. It is written as a comparison against the values
 * the cursor carries rather than through Prisma's own `cursor` option, because that one
 * resolves the row by id first — so a listing retired between two pages would match
 * nothing and end the catalogue early.
 *
 * **The inclusive bound on the key is what makes the index a seek rather than a scan**,
 * and it is the reason each branch says the key twice. `key > X OR (key = X AND id > Y)`
 * is the whole truth about where the page starts, but Postgres cannot read a start
 * position out of an `OR`: it takes the index for the `ORDER BY`, walks it from the top and
 * throws away everything before the cursor with a filter — a page deep in the catalogue
 * then costs what an offset would, which is the one thing a keyset page exists not to do.
 * `key >= X` beside it is redundant as a condition and decisive as an index condition, and
 * the `OR` stays to settle the rows level with the cursor. A row comparison —
 * `(key, id) > (X, Y)` — would say both at once and is what the index wants, but Prisma
 * cannot spell one.
 *
 * The bound is why the result is `AND`-ed rather than spread into `catalogueWhere`; see
 * the note there.
 *
 * The switch is exhaustive, which is what keeps it in step with `ORDER_BY` above: a fifth
 * sort in the contract stops compiling in both places, and in `catalogue-cursor.ts` with
 * them.
 */
function afterCursor(cursor: CatalogueCursor): Prisma.ListingWhereInput {
  switch (cursor.sort) {
    case "newest":
    case "oldest":
      return afterCreatedAt(cursor);
    case "priceAsc":
    case "priceDesc": {
      const { pricePerNightCents, id } = cursor;
      const { bound, strict, tie } = seekBounds(
        pricePerNightCents,
        id,
        seekDirection(cursor.sort !== "priceAsc", cursor.backwards),
      );
      return {
        pricePerNightCents: bound,
        OR: [{ pricePerNightCents: strict }, { pricePerNightCents, id: tie }],
      };
    }
  }
}

function toListing(
  row: Prisma.ListingGetPayload<{ include: typeof WITH_COVER }>,
): Listing {
  return {
    id: row.id,
    ownerId: row.ownerId,
    title: row.title,
    description: row.description,
    city: row.city,
    country: row.country,
    pricePerNightCents: cents(row.pricePerNightCents),
    capacity: row.capacity,
    cancellationPolicy: row.cancellationPolicy,
    nonRefundableDiscountBps: row.nonRefundableDiscountBps,
    timeZone: row.timeZone,
    checkInTime: row.checkInTime,
    location: { latitude: row.mapLatitude, longitude: row.mapLongitude },
    cover: toReadyPhotos(row.photos)[0] ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toListingDetail(
  row: Prisma.ListingGetPayload<{
    include: {
      weekdayPrices: true;
      datePrices: true;
      photos: typeof READY_PHOTOS;
    };
  }>,
): ListingDetail {
  return {
    ...toListing(row),
    pricing: toPricing(row.weekdayPrices, row.datePrices),
    photos: toReadyPhotos(row.photos),
  };
}

/**
 * Whether a booking fixes the listing's city and country: a pending request, or any stay
 * ever paid for — a past trip's history keeps naming the property it was at.
 */
async function hasPlaceLock(
  db: Pick<Prisma.TransactionClient, "booking">,
  listingId: string,
): Promise<boolean> {
  return (
    (await db.booking.findFirst({
      where: {
        listingId,
        OR: [
          {
            status: {
              in: [BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED],
            },
          },
          { paidAt: { not: null } },
        ],
      },
      select: { id: true },
    })) !== null
  );
}

type StayAhead = {
  id: string;
  guestId: string;
  from: string;
  to: string;
  status: BookingStatus;
};

/**
 * The stays still ahead (`isStayAhead` of the contract, which the stay's page reads too).
 * The SQL narrows by the earliest today of any zone and leaves out stays ended early; the
 * rule itself, with the listing's own day, is applied after.
 *
 * Locked, the rows are taken `FOR NO KEY UPDATE` in guest order: a payment racing with a
 * correction either confirms before this read and is told, or confirms after commit and
 * shows the corrected address from the start. Guest order also sets the order of the
 * recipient locks `recordNotification` takes.
 */
async function staysAhead(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  listingId: string,
  { lock }: { lock: boolean },
): Promise<StayAhead[]> {
  const now = new Date();
  const rows = await db.$queryRaw<
    {
      id: string;
      guestId: string;
      from: Date;
      to: Date;
      timeZone: string;
      status: BookingStatus;
    }[]
  >`
    SELECT id, guest_id AS "guestId", from_date AS "from", to_date AS "to",
           time_zone AS "timeZone", status
    FROM bookings
    WHERE listing_id = ${listingId}::uuid
      AND to_date >= ${earliestToday()}::date
      AND ended_early_at IS NULL
      AND status IN (
        ${BookingStatus.PENDING_PAYMENT}::"BookingStatus",
        ${BookingStatus.CONFIRMED}::"BookingStatus"
      )
    ORDER BY guest_id, id
    ${lock ? Prisma.sql`FOR NO KEY UPDATE` : Prisma.empty}
  `;

  return rows
    .map((row) => ({
      ...row,
      from: toIsoDate(row.from),
      to: toIsoDate(row.to),
    }))
    .filter((stay) => isStayAhead({ ...stay, endedEarlyAt: null }, now));
}

/**
 * Tells every guest with a confirmed stay ahead that the address they are due at was
 * corrected, in the transaction that writes it.
 */
async function recordAddressNotices(
  tx: Prisma.TransactionClient,
  listing: Listing,
  ahead: StayAhead[],
): Promise<ListingUpdate["notices"]> {
  const notices: ListingUpdate["notices"] = [];

  for (const stay of ahead) {
    if (stay.status !== BookingStatus.CONFIRMED) continue;

    const created = await recordNotification(tx, stay.guestId, {
      type: NotificationType.BOOKING_ADDRESS_CORRECTED,
      data: {
        bookingId: stay.id,
        listingId: listing.id,
        listingTitle: listing.title,
        from: stay.from,
        to: stay.to,
      },
    });

    if (created !== null) notices.push({ userId: stay.guestId, created });
  }

  return notices;
}

/**
 * The prices as nested writes of the listing. `replace` clears the old set first — inside
 * the same statement, so the listing is never seen with half a set — which is what makes a
 * `PATCH` carrying prices the whole of them rather than a merge.
 */
function pricingRows(
  pricing: ListingPricing,
  replace = false,
): Pick<Prisma.ListingUpdateInput, "weekdayPrices" | "datePrices"> &
  Pick<Prisma.ListingCreateInput, "weekdayPrices" | "datePrices"> {
  const weekdays = Object.entries(pricing.weekdays).flatMap(
    ([weekday, priceCents]) =>
      priceCents === undefined
        ? []
        : [{ weekday: weekdayOf(weekday), priceCents }],
  );
  const dates = pricing.dates.map(({ date, priceCents }) => ({
    // A `YYYY-MM-DD` parses as UTC midnight, which is what a `@db.Date` holds.
    date: new Date(date),
    priceCents,
  }));

  return {
    weekdayPrices: {
      ...(replace ? { deleteMany: {} } : {}),
      create: weekdays,
    },
    datePrices: {
      ...(replace ? { deleteMany: {} } : {}),
      create: dates,
    },
  };
}

/**
 * `Object.entries` widens the keys of `weekdays` back to `string`; the parse narrows one
 * again without a cast, and the input was validated against the same enum before it got
 * here, so the throw is unreachable from a request.
 */
function weekdayOf(key: string): Weekday {
  const parsed = weekdaySchema.safeParse(key);

  if (!parsed.success) throw new Error(`${key} is not a day of the week`);

  return parsed.data;
}
