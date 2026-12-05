import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { App } from "supertest/types";
import { AppModule } from "../../src/app.module";
import {
  DatesUnavailableError,
  GuestNotFoundError,
  ListingNotFoundError,
} from "../../src/booking/domain/booking.errors";
import { BookingRepository } from "../../src/booking/infrastructure/booking.repository";
import { PrismaService } from "../../src/prisma/prisma.service";
import { HOLD_TTL_MS } from "../../src/booking/domain/booking-status";
import { resetDatabase } from "../support/database";
import { inDays } from "../support/dates";
import { resetQueue } from "../support/queue";

/**
 * What the HTTP tests cannot provoke on demand, called directly against the real database:
 *
 *  - an `EXCLUDE` constraint violation (`23P01`) when two overlapping active stays race
 *    past the in-transaction overlap check — an adapter-specific error shape, a nested,
 *    undocumented path one Prisma upgrade away from falling through to a 500;
 *  - a guest the token names and the table no longer holds as an account — gone, or
 *    erased — refused by the locked read of the guest's row before any insert. Neither
 *    foreign key reaches the insert any more: a missing listing is refused by the `FOR
 *    UPDATE` read, a missing guest by that one, and the translation of `23503` stays in
 *    `create` only as a backstop for a row deleted around the API.
 *
 * The unit spec cannot reach either: it fakes the repository.
 */
describe("BookingRepository foreign keys (e2e)", () => {
  let app: INestApplication<App>;
  let prismaService: PrismaService;
  let bookingRepository: BookingRepository;
  let guestId: string;
  let listingId: string;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prismaService = app.get(PrismaService);
    bookingRepository = app.get(BookingRepository);

    await resetDatabase(app);
    await resetQueue(app);

    const guest = await prismaService.user.create({
      data: {
        name: "Keys Guest",
        email: "keys-guest@example.com",
        passwordHash: "hash",
      },
    });
    const owner = await prismaService.user.create({
      data: {
        name: "Keys Owner",
        email: "keys-owner@example.com",
        passwordHash: "hash",
      },
    });
    const listing = await prismaService.listing.create({
      data: {
        ownerId: owner.id,
        title: "Cabin by the lake",
        description: "Two rooms, a jetty and no neighbours.",
        city: "Lisbon",
        country: "PT",
        address: {
          addressLine1: "1 Quay Street",
          latitude: 38.7105,
          longitude: -9.1302,
        },
        mapLatitude: 38.71,
        mapLongitude: -9.13,
        pricePerNightCents: 12_000,
        capacity: 4,
      },
    });

    guestId = guest.id;
    listingId = listing.id;
  });

  afterEach(async () => {
    await app.close();
  });

  const dates = { from: inDays(30), to: inDays(34) };

  it("writes a booking as a pending hold when both rows are there", async () => {
    const { booking } = await bookingRepository.create(guestId, {
      listingId,
      ...dates,
    });

    expect(booking).toMatchObject({
      guestId,
      listingId,
      ...dates,
      status: "PENDING_PAYMENT",
    });
    // The deadline is the payment window, not merely some moment: this is the one place
    // that decides it, so this is where the fifteen minutes are asserted.
    expect(
      Date.parse(String(booking.expiresAt)) - Date.parse(booking.createdAt),
    ).toBeCloseTo(HOLD_TTL_MS, -3);
  });

  // A missing listing is now refused by the `FOR UPDATE` read at the top of the
  // transaction, before any insert — but it still has to be a `ListingNotFoundError`.
  it("names the listing when it is missing under the lock", async () => {
    await expect(
      bookingRepository.create(guestId, { listingId: randomUUID(), ...dates }),
    ).rejects.toThrow(ListingNotFoundError);
  });

  // The overlap the in-transaction check catches — the informative path.
  it("refuses an overlapping range with DatesUnavailableError", async () => {
    await bookingRepository.create(guestId, { listingId, ...dates });

    await expect(
      bookingRepository.create(guestId, {
        listingId,
        from: inDays(32),
        to: inDays(36),
      }),
    ).rejects.toThrow(DatesUnavailableError);
  });

  // Racing past that check lands on the EXCLUDE constraint (`23P01`); the point is that it
  // still resolves to the domain error rather than a raw Prisma one.
  it("refuses a racing overlap with the same domain error", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () =>
        bookingRepository.create(guestId, { listingId, ...dates }),
      ),
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    for (const result of rejected) {
      expect(result.reason).toBeInstanceOf(DatesUnavailableError);
    }
  });

  // The token names the guest and JwtStrategy reads no database, so the locked read of the
  // guest's row is what finds an account that is not there to take a hold.
  it("refuses a guest whose account is gone or erased", async () => {
    await expect(
      bookingRepository.create(randomUUID(), { listingId, ...dates }),
    ).rejects.toThrow(GuestNotFoundError);

    await prismaService.user.update({
      where: { id: guestId },
      data: { deletedAt: new Date() },
    });

    await expect(
      bookingRepository.create(guestId, { listingId, ...dates }),
    ).rejects.toThrow(GuestNotFoundError);
  });

  /**
   * `lapsedHolds` and `holdsTheSlot` are written around `expires_at`, and under SQL's
   * three-valued logic a `PENDING_PAYMENT` row without one makes both of them NULL: a hold
   * no read of this repository can see, that no sweep can ever release, and that the
   * `EXCLUDE` constraint — which filters on the status alone — goes on counting. The
   * catalogue would offer nights `POST /bookings` then refuses, permanently.
   *
   * Nothing in this codebase writes such a row, which is exactly why the assumption is
   * worth pinning to the database rather than to a reading of `create`. The insert is
   * therefore raw: through the repository the case is unreachable by construction.
   */
  it("refuses a hold with no deadline at all", async () => {
    await expect(
      prismaService.$executeRaw`
        INSERT INTO bookings (id, listing_id, guest_id, from_date, to_date, status, expires_at, amount_cents, discount_cents, currency, cancellation_policy, time_zone, check_in_time, check_in_at)
        VALUES (gen_random_uuid(), ${listingId}::uuid, ${guestId}::uuid,
                ${dates.from}::date, ${dates.to}::date, 'PENDING_PAYMENT', NULL, 480, 0, 'usd', 'FLEXIBLE', 'UTC', '00:00', ${dates.from}::timestamp)
      `,
    ).rejects.toThrow(/bookings_hold_has_deadline/);

    // The statuses that no longer hold by a deadline keep the right to have none — which
    // is what the seed writes.
    await expect(
      prismaService.$executeRaw`
        INSERT INTO bookings (id, listing_id, guest_id, from_date, to_date, status, expires_at, amount_cents, discount_cents, currency, cancellation_policy, time_zone, check_in_time, check_in_at)
        VALUES (gen_random_uuid(), ${listingId}::uuid, ${guestId}::uuid,
                ${dates.from}::date, ${dates.to}::date, 'CONFIRMED', NULL, 480, 0, 'usd', 'FLEXIBLE', 'UTC', '00:00', ${dates.from}::timestamp)
      `,
    ).resolves.toBe(1);
  });

  /**
   * The bounds of the non-refundable rate on the columns, for the writes that go around the
   * API — the contract refuses every one of these before a row is written, so the inserts
   * are raw. Each stay gets nights of its own, so the `EXCLUDE` constraint stays out of it.
   */
  it("holds a stay's discount and a listing's rate to the contract's bounds", async () => {
    let week = 0;

    const stay = (
      amountCents: number,
      discountCents: number,
      checkInTime = "00:00",
    ) => {
      week += 1;

      return prismaService.$executeRaw`
        INSERT INTO bookings (id, listing_id, guest_id, from_date, to_date, status, amount_cents, discount_cents, currency, cancellation_policy, time_zone, check_in_time, check_in_at)
        VALUES (gen_random_uuid(), ${listingId}::uuid, ${guestId}::uuid,
                ${inDays(7 * week)}::date, ${inDays(7 * week + 1)}::date, 'CONFIRMED',
                ${amountCents}, ${discountCents}, 'usd', 'NON_REFUNDABLE', 'UTC', ${checkInTime},
                ${inDays(7 * week)}::timestamp)
      `;
    };

    // Half of an odd total rounded to the guest is one cent past what is charged, and no more.
    await expect(stay(6_000, 6_001)).resolves.toBe(1);
    await expect(stay(6_000, 6_002)).rejects.toThrow(
      /bookings_discount_within_amount/,
    );
    await expect(stay(6_000, -1)).rejects.toThrow(
      /bookings_discount_within_amount/,
    );
    // The check-in time the stay copied is `HH:mm` on the column too.
    await expect(stay(6_000, 0, "24:00")).rejects.toThrow(
      /bookings_check_in_time_format/,
    );

    const rate = (bps: number, policy = "FLEXIBLE") =>
      prismaService.$executeRaw`
        UPDATE listings
        SET non_refundable_discount_bps = ${bps},
            cancellation_policy = ${policy}::"CancellationPolicy"
        WHERE id = ${listingId}::uuid
      `;

    await expect(rate(100)).resolves.toBe(1);
    await expect(rate(5_000)).resolves.toBe(1);
    await expect(rate(99)).rejects.toThrow(/listings_discount_within_contract/);
    await expect(rate(5_001)).rejects.toThrow(
      /listings_discount_within_contract/,
    );
    await expect(rate(1_000, "NON_REFUNDABLE")).rejects.toThrow(
      /listings_rate_beside_refundable_policy/,
    );
  });

  // Both at once resolves to whichever key Postgres checks first, and the point is only
  // that it stays one of the two rather than falling through to the raw Prisma error.
  it("still names a key when neither row exists", async () => {
    await expect(
      bookingRepository.create(randomUUID(), {
        listingId: randomUUID(),
        ...dates,
      }),
    ).rejects.toThrow(/^(Listing|Guest) .* not found$/);
  });
});
