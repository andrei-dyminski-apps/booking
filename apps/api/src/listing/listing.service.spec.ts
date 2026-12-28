import { Test } from "@nestjs/testing";
import {
  APPROXIMATE_LOCATION_RADIUS_M,
  Role,
  type BookedRange,
  type CreateListingInput,
  type EditableListing,
  type Listing,
  type ListingAddress,
  type ListingDetail,
  type ListingPricing,
  type ListingQuery,
  type UpdateListingInput,
} from "@repo/contracts";
import { refusalOf } from "../common/testing/refusal";
import type { PublicOf } from "../common/testing/public-of.fakes";
import { cents } from "../payment/domain/money";
import type { AuthenticatedUser } from "../auth/auth.types";
import { BookingRepository } from "../booking/infrastructure/booking.repository";
import type { Page } from "../common/paging";
import { decodeCursor, type CatalogueCursor } from "./catalogue-cursor";
import {
  ListingChangedError,
  RateUnderNonRefundablePolicyError,
} from "./listing.errors";
import {
  ListingRepository,
  type ListingUpdate,
  type ListingUpdateAccess,
} from "./listing.repository";
import { NotificationService } from "../notification/notification.service";
import { PhotoStorage } from "../photo/application/ports/photo-storage";
import { ListingService } from "./listing.service";
import {
  approximateLocation,
  distanceInMetres,
  keepsPublishedPoint,
  samePoint,
  type MapPoint,
} from "./domain/approximate-location";

const OWNER_ID = "6d0f2c1e-1a2b-4c3d-8e5f-9a0b1c2d3e4f";
const OTHER_OWNER_ID = "7e1a3d2f-2b3c-4d5e-9f6a-0b1c2d3e4f50";
const LISTING_NOT_FOUND = { status: 404, code: "LISTING_NOT_FOUND" };
const LISTING_NOT_OWNED = { status: 403, code: "LISTING_NOT_OWNED" };
const UNKNOWN_ID = "0b6f7f6e-2f4c-4a52-9a5e-8f1f6d2c3b4a";

const input: CreateListingInput = {
  title: "Loft above the harbour",
  description: "Two rooms under the roof and a wall of glass facing the water.",
  city: "Lisbon",
  country: "PT",
  address: {
    addressLine1: "1 Quay Street",
    latitude: 38.7105,
    longitude: -9.1302,
  },
  pricePerNightCents: cents(12_000),
  capacity: 4,
};

/** What a listing created without exceptions to its price has: none of either kind. */
const NO_EXCEPTIONS: ListingPricing = { weekdays: {}, dates: [] };

const weekendPricing: ListingPricing = {
  weekdays: { fri: cents(15_000), sat: cents(16_000) },
  dates: [{ date: "2099-12-31", priceCents: cents(40_000) }],
};

/** The whole of a catalogue query, so a test names only the part it is about. */
const query = (over: Partial<ListingQuery> = {}): ListingQuery => ({
  limit: 20,
  sort: "newest",
  ...over,
});

const userWith = (id: string, role: Role): AuthenticatedUser => ({
  id,
  email: "someone@example.com",
  role,
});

const owner = userWith(OWNER_ID, Role.USER);
const otherOwner = userWith(OTHER_OWNER_ID, Role.USER);
const admin = userWith(OTHER_OWNER_ID, Role.ADMIN);

/**
 * The repository is faked rather than mocked: the role check happens before the service,
 * in RolesGuard, so what is left to cover here is which rows a caller ends up with and
 * which ones are refused — and a mock that records arguments can only assert the call the
 * service happens to make today. The ordering, the row shape and the Prisma error codes
 * now belong to the repository and are covered by e2e against a real database.
 */
class FakeListingRepository implements PublicOf<ListingRepository> {
  /** Every row the table holds, the retired ones included — storage, not the catalogue. */
  readonly rows = new Map<string, Listing>();

  /** The ids `softDelete` has stamped: still stored, no longer offered to anybody. */
  readonly retired = new Set<string>();

  /**
   * The exceptions to each listing's price, apart from the row: they are a table of their
   * own in storage, and a `Listing` answered by a write does not carry them.
   */
  readonly pricing = new Map<string, ListingPricing>();
  private readonly addresses = new Map<string, ListingAddress>();

  /**
   * Set to have a write lose the race against a retirement the read before it could not
   * see.
   */
  vanishingListing = false;

  /**
   * The filters, the ordering and the keyset comparison are the repository's and are
   * covered by e2e against a real database. What the service decides about a page is the
   * cursor — whether one is issued and what an unreadable one costs — so that is all this
   * models: rows in the order they were created, walked from the one the cursor names.
   */
  findPage(
    query: ListingQuery,
    cursor: CatalogueCursor | null,
  ): Promise<Page<Listing>> {
    const offered = this.offered();
    const start =
      cursor === null
        ? 0
        : offered.findIndex((listing) => listing.id === cursor.id) + 1;

    return Promise.resolve({
      items: offered.slice(start, start + query.limit),
      hasMore: start + query.limit < offered.length,
    });
  }

  findByOwner(ownerId: string): Promise<Listing[]> {
    return Promise.resolve(
      this.offered().filter((listing) => listing.ownerId === ownerId),
    );
  }

  findById(
    id: string,
    { includeRetired = false } = {},
  ): Promise<Listing | null> {
    const stored = this.rows.get(id);

    return Promise.resolve(
      stored === undefined || (!includeRetired && this.retired.has(id))
        ? null
        : stored,
    );
  }

  async findEditable(
    id: string,
    ownerId?: string,
  ): Promise<Omit<EditableListing, "photoUploads"> | null> {
    const listing = await this.findById(id, {
      includeRetired: ownerId === undefined,
    });
    const address = this.addresses.get(id);
    const retired = this.retired.has(id);

    return listing !== null &&
      address !== undefined &&
      (ownerId === undefined || listing.ownerId === ownerId)
      ? {
          ...listing,
          address,
          pricing: this.pricing.get(id) ?? NO_EXCEPTIONS,
          photos: [],
          retired,
          locationLocked: retired,
          addressLocked: false,
        }
      : null;
  }

  findDetailById(id: string): Promise<ListingDetail | null> {
    const stored = this.rows.get(id);

    return Promise.resolve(
      stored === undefined || this.retired.has(id)
        ? null
        : {
            ...stored,
            pricing: this.pricing.get(id) ?? NO_EXCEPTIONS,
            photos: [],
          },
    );
  }

  create(ownerId: string, listing: CreateListingInput): Promise<Listing> {
    const { pricing, address, ...fields } = listing;
    const stored: Listing = {
      // Shaped like the real thing: a cursor carries the id and refuses one that is not a
      // uuid, so `listing-1` would make this fake unable to page.
      id: `00000000-0000-4000-8000-${String(this.rows.size + 1).padStart(12, "0")}`,
      ownerId,
      ...fields,
      cancellationPolicy: fields.cancellationPolicy ?? "FLEXIBLE",
      nonRefundableDiscountBps: fields.nonRefundableDiscountBps ?? null,
      timeZone: fields.timeZone ?? "UTC",
      checkInTime: fields.checkInTime ?? "15:00",
      location: approximateLocation(address, Math.random),
      cover: null,
      createdAt: "2026-08-20T12:00:00.000Z",
      updatedAt: "2026-08-20T12:00:00.000Z",
    };

    this.rows.set(stored.id, stored);
    this.pricing.set(stored.id, pricing ?? NO_EXCEPTIONS);
    this.addresses.set(stored.id, address);

    return Promise.resolve(stored);
  }

  update(
    id: string,
    listing: UpdateListingInput,
    { includeRetired }: ListingUpdateAccess,
  ): Promise<ListingUpdate | null> {
    const stored = this.rows.get(id);

    if (
      stored === undefined ||
      (!includeRetired && this.retired.has(id)) ||
      this.vanishingListing
    ) {
      return Promise.resolve(null);
    }

    const { pricing, address, expectedUpdatedAt, ...fields } = listing;

    if (
      expectedUpdatedAt !== undefined &&
      expectedUpdatedAt !== stored.updatedAt
    ) {
      return Promise.reject(new ListingChangedError(id));
    }

    const storedAddress = this.addresses.get(id);
    const pointMoved =
      address !== undefined &&
      (storedAddress === undefined ||
        !keepsPublishedPoint(stored.location, storedAddress, address));
    const updated: Listing = {
      ...stored,
      ...fields,
      ...(pointMoved
        ? { location: approximateLocation(address, Math.random) }
        : {}),
      updatedAt: "2026-08-21T12:00:00.000Z",
    };

    // `listings_rate_beside_refundable_policy`, as the real update translates it.
    if (
      updated.cancellationPolicy === "NON_REFUNDABLE" &&
      updated.nonRefundableDiscountBps !== null
    ) {
      return Promise.reject(new RateUnderNonRefundablePolicyError(id));
    }

    this.rows.set(id, updated);

    // Replaced whole, never merged: see `pricing` on `createListingSchema`.
    if (pricing !== undefined) this.pricing.set(id, pricing);
    if (address !== undefined) this.addresses.set(id, address);

    return Promise.resolve({ listing: updated, notices: [] });
  }

  softDelete(id: string): Promise<boolean> {
    if (!this.rows.has(id) || this.retired.has(id) || this.vanishingListing) {
      return Promise.resolve(false);
    }

    this.retired.add(id);

    return Promise.resolve(true);
  }

  private offered(): Listing[] {
    return [...this.rows.values()].filter(
      (listing) => !this.retired.has(listing.id),
    );
  }
}

/**
 * `ListingService` reaches one method of the booking repository and nothing else, so the
 * fake declares exactly that much: what the ranges mean, and the query that finds them,
 * belong to the module that owns the rows.
 */
class FakeBookingRepository implements Pick<
  PublicOf<BookingRepository>,
  "findActiveRanges"
> {
  booked: BookedRange[] = [];

  findActiveRanges(): Promise<BookedRange[]> {
    return Promise.resolve(this.booked);
  }
}

describe("ListingService", () => {
  let service: ListingService;
  let listingRepository: FakeListingRepository;
  let bookingRepository: FakeBookingRepository;

  /** A listing `owner` owns — the row every rule below acts on. */
  const listedByOwner = async (): Promise<string> =>
    (await service.create(OWNER_ID, input)).id;

  beforeEach(async () => {
    listingRepository = new FakeListingRepository();
    bookingRepository = new FakeBookingRepository();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ListingService,
        { provide: ListingRepository, useValue: listingRepository },
        { provide: BookingRepository, useValue: bookingRepository },
        {
          provide: NotificationService,
          useValue: { publishCreated: jest.fn() },
        },
        { provide: PhotoStorage, useValue: { enabled: true } },
      ],
    }).compile();

    service = moduleRef.get(ListingService);
  });

  it("takes the owner from the session rather than from the body", async () => {
    const listing = await service.create(OWNER_ID, input);

    // The address is private: a write answers the public `Listing`, without it.
    const { title, city, country, pricePerNightCents, capacity } = input;

    expect(listing).toMatchObject({
      title,
      city,
      country,
      pricePerNightCents,
      capacity,
      ownerId: OWNER_ID,
    });
    expect(listing).not.toHaveProperty("address");
  });

  it("publishes a point near the address, drawn again only when the address moves it out of the circle", async () => {
    const created = await service.create(OWNER_ID, input);

    const towards = (point: MapPoint, share: number): MapPoint => ({
      latitude:
        input.address.latitude +
        (point.latitude - input.address.latitude) * share,
      longitude:
        input.address.longitude +
        (point.longitude - input.address.longitude) * share,
    });

    expect(samePoint(created.location, input.address)).toBe(false);
    expect(
      distanceInMetres(created.location, input.address),
    ).toBeLessThanOrEqual(APPROXIMATE_LOCATION_RADIUS_M);

    const renamed = await service.update(
      created.id,
      { address: { ...input.address, addressLine2: "Flat 2" } },
      owner,
    );
    expect(renamed.location).toEqual(created.location);

    // A tenth of the way towards the published point keeps it inside the circle: a nudge is
    // not a fresh sample of the same door.
    const nudged = await service.update(
      created.id,
      { address: { ...input.address, ...towards(created.location, 0.1) } },
      owner,
    );
    expect(nudged.location).toEqual(created.location);

    const moved = { ...input.address, latitude: 41.1496, longitude: -8.611 };
    const relocated = await service.update(
      created.id,
      { address: moved },
      owner,
    );
    expect(relocated.location).not.toEqual(created.location);
    expect(distanceInMetres(relocated.location, moved)).toBeLessThanOrEqual(
      APPROXIMATE_LOCATION_RADIUS_M,
    );
  });

  it("scopes an owner's dashboard to their own listings", async () => {
    await listedByOwner();
    await service.create(OTHER_OWNER_ID, input);

    await expect(service.findPage(query())).resolves.toMatchObject({
      items: [{ ownerId: OWNER_ID }, { ownerId: OTHER_OWNER_ID }],
      nextCursor: null,
    });
    await expect(service.findByOwner(OWNER_ID)).resolves.toMatchObject([
      { ownerId: OWNER_ID },
    ]);
  });

  it("lets the owner edit their listing", async () => {
    const id = await listedByOwner();

    await expect(
      service.update(id, { capacity: 6 }, owner),
    ).resolves.toMatchObject({ id, capacity: 6 });
  });

  it("refuses an owner who does not own the listing", async () => {
    const id = await listedByOwner();

    await expect(
      refusalOf(service.update(id, { capacity: 6 }, otherOwner)),
    ).resolves.toEqual(LISTING_NOT_OWNED);
    await expect(refusalOf(service.remove(id, otherOwner))).resolves.toEqual(
      LISTING_NOT_OWNED,
    );
    await expect(service.findOne(id)).resolves.toMatchObject({
      capacity: input.capacity,
    });
  });

  it("lets an admin edit and delete a listing they do not own", async () => {
    const id = await listedByOwner();

    await expect(
      service.update(id, { capacity: 6 }, admin),
    ).resolves.toMatchObject({ id });

    await service.remove(id, admin);
    await expect(refusalOf(service.findOne(id))).resolves.toEqual(
      LISTING_NOT_FOUND,
    );
  });

  it("allows only admins and only address corrections on a retired listing", async () => {
    const id = await listedByOwner();
    const address = {
      addressLine1: "2 Harbour Lane",
      latitude: 38.7105,
      longitude: -9.1302,
    };
    await service.remove(id, owner);

    await expect(service.findEditable(id, admin)).resolves.toMatchObject({
      retired: true,
    });
    await expect(refusalOf(service.findEditable(id, owner))).resolves.toEqual(
      LISTING_NOT_FOUND,
    );
    await expect(
      refusalOf(service.update(id, { address }, owner)),
    ).resolves.toEqual(LISTING_NOT_FOUND);
    await expect(
      refusalOf(service.update(id, { address, capacity: 6 }, admin)),
    ).resolves.toEqual(LISTING_NOT_FOUND);
    await expect(service.update(id, { address }, admin)).resolves.toMatchObject(
      { id },
    );
  });

  it("retires the listing instead of deleting the row a stay would point at", async () => {
    const id = await listedByOwner();

    await service.remove(id, owner);

    expect(listingRepository.rows.has(id)).toBe(true);
    expect(listingRepository.retired.has(id)).toBe(true);
  });

  it("takes a retired listing out of the catalogue and its owner's dashboard", async () => {
    const id = await listedByOwner();

    await service.remove(id, owner);

    await expect(service.findPage(query())).resolves.toMatchObject({
      items: [],
    });
    await expect(service.findByOwner(OWNER_ID)).resolves.toHaveLength(0);
    await expect(refusalOf(service.findOne(id))).resolves.toEqual(
      LISTING_NOT_FOUND,
    );
  });

  it("refuses to edit or retire a listing that is already retired", async () => {
    const id = await listedByOwner();

    await service.remove(id, owner);

    await expect(
      refusalOf(service.update(id, { capacity: 6 }, owner)),
    ).resolves.toEqual(LISTING_NOT_FOUND);
    await expect(refusalOf(service.remove(id, owner))).resolves.toEqual(
      LISTING_NOT_FOUND,
    );
  });

  it("refuses a policy or a discount that would meet the other half on the row", async () => {
    const id = await listedByOwner();

    await service.update(id, { nonRefundableDiscountBps: 1_000 }, owner);
    await expect(
      refusalOf(
        service.update(id, { cancellationPolicy: "NON_REFUNDABLE" }, owner),
      ),
    ).resolves.toEqual({
      status: 400,
      code: "RATE_UNDER_NON_REFUNDABLE_POLICY",
    });

    await service.update(id, { nonRefundableDiscountBps: null }, owner);
    await service.update(id, { cancellationPolicy: "NON_REFUNDABLE" }, owner);
    await expect(
      refusalOf(service.update(id, { nonRefundableDiscountBps: 1_000 }, owner)),
    ).resolves.toEqual({
      status: 400,
      code: "RATE_UNDER_NON_REFUNDABLE_POLICY",
    });
    await expect(service.findOne(id)).resolves.toMatchObject({
      cancellationPolicy: "NON_REFUNDABLE",
      nonRefundableDiscountBps: null,
    });
  });

  it("refuses an edit made against a version saved over since, and takes the current one", async () => {
    const id = await listedByOwner();
    const opened = await service.findOne(id);

    await service.update(id, { capacity: 6 }, owner);
    await expect(
      refusalOf(
        service.update(
          id,
          { capacity: 2, expectedUpdatedAt: opened.updatedAt },
          owner,
        ),
      ),
    ).resolves.toEqual({ status: 409, code: "LISTING_CHANGED" });
    await expect(service.findOne(id)).resolves.toMatchObject({ capacity: 6 });

    const current = await service.findOne(id);

    await expect(
      service.update(
        id,
        { capacity: 2, expectedUpdatedAt: current.updatedAt },
        owner,
      ),
    ).resolves.toMatchObject({ capacity: 2 });
  });

  it("answers 404 when the listing is retired just before the write", async () => {
    const id = await listedByOwner();

    listingRepository.vanishingListing = true;

    await expect(
      refusalOf(service.update(id, { capacity: 6 }, owner)),
    ).resolves.toEqual(LISTING_NOT_FOUND);
    await expect(refusalOf(service.remove(id, owner))).resolves.toEqual(
      LISTING_NOT_FOUND,
    );
  });

  it("issues a cursor while there is another page, and none on the last one", async () => {
    const first = await service.create(OWNER_ID, input);
    const second = await service.create(OWNER_ID, input);

    const page = await service.findPage(query({ limit: 1 }));

    expect(page.items).toMatchObject([{ id: first.id }]);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeCursor(String(page.nextCursor))).toEqual({
      sort: "newest",
      createdAt: new Date(first.createdAt),
      id: first.id,
    });

    await expect(
      service.findPage(query({ limit: 1, cursor: String(page.nextCursor) })),
    ).resolves.toMatchObject({ items: [{ id: second.id }], nextCursor: null });
  });

  /**
   * The ordering itself belongs to the repository and is covered by e2e; what the service
   * decides is which key the cursor it hands back is made of. So the row the fake ends the
   * page on carries a price of its own — a cursor built from `input` would read the same
   * whether the service asked for the price or fell back to the timestamp.
   */
  it("issues a cursor made of the key the ordering sorts by", async () => {
    const first = await service.create(OWNER_ID, {
      ...input,
      pricePerNightCents: cents(1),
    });
    await service.create(OWNER_ID, input);

    const page = await service.findPage(query({ limit: 1, sort: "priceAsc" }));

    expect(first.pricePerNightCents).not.toBe(input.pricePerNightCents);
    expect(decodeCursor(String(page.nextCursor))).toEqual({
      sort: "priceAsc",
      pricePerNightCents: first.pricePerNightCents,
      id: first.id,
    });
  });

  // A client can only ever hand back a cursor this API issued, so a broken one is a
  // mistake worth naming rather than a silent first page.
  it("refuses a cursor it did not issue", async () => {
    await expect(
      refusalOf(service.findPage(query({ cursor: "not-a-cursor" }))),
    ).resolves.toEqual({ status: 400, code: "CURSOR_MALFORMED" });
  });

  /**
   * A cursor names a place in one ordering, so it says nothing about any other. Reading it
   * against a different `sort` would return rows that are a page of neither list —
   * changing what the catalogue is ordered by starts the pages again, and that is what the
   * refusal tells the client to do.
   */
  it("refuses a cursor issued under a different ordering", async () => {
    await service.create(OWNER_ID, input);
    await service.create(OWNER_ID, input);

    const page = await service.findPage(query({ limit: 1 }));

    await expect(
      refusalOf(
        service.findPage(
          query({
            limit: 1,
            sort: "priceAsc",
            cursor: String(page.nextCursor),
          }),
        ),
      ),
    ).resolves.toEqual({ status: 400, code: "CURSOR_ORDERING_MISMATCH" });
  });

  it("reports the nights a listing is taken for, and hides a retired one entirely", async () => {
    const id = await listedByOwner();
    const window = { from: "2026-09-01", to: "2026-09-30" };

    bookingRepository.booked = [{ from: "2026-09-10", to: "2026-09-14" }];

    await expect(service.availability(id, window)).resolves.toEqual({
      listingId: id,
      ...window,
      booked: [{ from: "2026-09-10", to: "2026-09-14" }],
    });

    await service.remove(id, owner);

    await expect(refusalOf(service.availability(id, window))).resolves.toEqual(
      LISTING_NOT_FOUND,
    );
  });

  it("answers one listing with the exceptions to its price, and none for one created without", async () => {
    const plain = await listedByOwner();
    const priced = (
      await service.create(OWNER_ID, { ...input, pricing: weekendPricing })
    ).id;

    await expect(service.findOne(plain)).resolves.toMatchObject({
      pricePerNightCents: input.pricePerNightCents,
      pricing: NO_EXCEPTIONS,
    });
    await expect(service.findOne(priced)).resolves.toMatchObject({
      pricing: weekendPricing,
    });
  });

  it("replaces the prices on an edit that carries them, and keeps them on one that does not", async () => {
    const id = (
      await service.create(OWNER_ID, { ...input, pricing: weekendPricing })
    ).id;

    await service.update(id, { capacity: 6 }, owner);
    await expect(service.findOne(id)).resolves.toMatchObject({
      pricing: weekendPricing,
    });

    const fridaysOnly: ListingPricing = {
      weekdays: { fri: cents(14_000) },
      dates: [],
    };

    await service.update(id, { pricing: fridaysOnly }, owner);
    await expect(service.findOne(id)).resolves.toMatchObject({
      capacity: 6,
      pricing: fridaysOnly,
    });
  });

  it("refuses to change the prices of somebody else's listing", async () => {
    const id = await listedByOwner();

    await expect(
      refusalOf(service.update(id, { pricing: weekendPricing }, otherOwner)),
    ).resolves.toEqual(LISTING_NOT_OWNED);
    await expect(service.findOne(id)).resolves.toMatchObject({
      pricing: NO_EXCEPTIONS,
    });
  });

  it("answers LISTING_NOT_FOUND for an unknown id, before any ownership check", async () => {
    await expect(refusalOf(service.findOne(UNKNOWN_ID))).resolves.toEqual(
      LISTING_NOT_FOUND,
    );
    await expect(
      refusalOf(service.update(UNKNOWN_ID, { capacity: 6 }, otherOwner)),
    ).resolves.toEqual(LISTING_NOT_FOUND);
  });
});
