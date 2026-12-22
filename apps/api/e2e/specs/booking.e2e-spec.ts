import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { App } from "supertest/types";
import { tz } from "@date-fns/tz";
import { addDays, format, parseISO } from "date-fns";
import {
  CHECK_IN_DAY_PAST,
  Role,
  apiErrorSchema,
  bookingDetailSchema,
  bookingPageSchema,
  bookingSchema,
  earliestToday,
  editableListingSchema,
  listingSchema,
  notificationPageSchema,
  type Booking,
  type BookingPage,
  type CreateBookingInput,
  type CreateListingInput,
  stayDay,
} from "@repo/contracts";
import { cents } from "../../src/payment/domain/money";
import { AppModule } from "../../src/app.module";
import * as notificationRecords from "../../src/notification/notification.repository";
import { PrismaService } from "../../src/prisma/prisma.service";
import { resetDatabase } from "../support/database";
import { inDays } from "../support/dates";
import { HOLD_TTL_MS } from "../../src/booking/domain/booking-status";
import { resetQueue } from "../support/queue";
import {
  credentialsFor,
  hostCredentials,
  signIn,
  signInAs,
  type Agent,
} from "../support/session";
import { issueCodesOf } from "../support/api-error";

const IN_UTC = { in: tz("UTC") };

const listingInput: CreateListingInput = {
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

/** The code a refused call answered with. The status is asserted by the `.expect(...)` before it. */
const codeOf = (response: { body: unknown }): string =>
  apiErrorSchema.parse(response.body).code;

describe("BookingController (e2e)", () => {
  let app: INestApplication<App>;
  // Every booking route sits behind the global JwtAuthGuard, so the spec talks to the API
  // through signed-in agents rather than bare requests — one per role, because what a
  // booking route answers now depends on who is asking.
  let guest: Agent;
  let otherGuest: Agent;
  let owner: Agent;
  let admin: Agent;

  let input: CreateBookingInput;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    // Tests hit the real database and Redis from docker-compose — reset both.
    await resetDatabase(app);
    await resetQueue(app);

    guest = await signInAs(app, Role.USER);
    otherGuest = await signInAs(app, Role.USER, {
      name: "E2E Second Guest",
      email: "e2e-guest-2@example.com",
      password: "password123",
    });
    owner = await signIn(app, hostCredentials);
    admin = await signInAs(app, Role.ADMIN);

    const listing = await owner
      .post("/listings")
      .send(listingInput)
      .expect(201);

    input = {
      listingId: (listing.body as { id: string }).id,
      from: inDays(10),
      to: inDays(14),
    };
  });

  afterEach(async () => {
    await app.close();
  });

  /** One page of `GET /bookings`, parsed against the contract like every other answer. */
  const page = async (
    agent: Agent,
    search: Record<string, string> = {},
  ): Promise<BookingPage> =>
    bookingPageSchema.parse(
      (await agent.get("/bookings").query(search).expect(200)).body,
    );

  /** The rows of that page, for the assertions that are about the scope or the filters. */
  const stays = async (
    agent: Agent,
    search: Record<string, string> = {},
  ): Promise<Booking[]> => (await page(agent, search)).items;

  it("creates a booking and answers with a body matching the contract schema", async () => {
    const response = await guest.post("/bookings").send(input).expect(201);
    const booking = bookingSchema.parse(response.body);
    const session = await guest.get("/auth/me").expect(200);

    // The guest is the session, not a field of the request.
    expect(booking.guestId).toBe((session.body as { id: string }).id);
    // A fresh booking is a hold, and the deadline is the payment window rather than any
    // non-null moment: HOLD_TTL_MS after the row was written. A second of tolerance,
    // because the two timestamps are taken by different statements.
    expect(booking.status).toBe("PENDING_PAYMENT");
    expect(
      Date.parse(String(booking.expiresAt)) - Date.parse(booking.createdAt),
    ).toBeCloseTo(HOLD_TTL_MS, -3);
  });

  /**
   * The one thing on the API surface that resolves a retired listing, and the reason the
   * booking carries a summary of it at all: the row is kept so a stay can go on naming
   * where it was, while `GET /listings/:id` answers 404 for it — to the guest holding the
   * booking as much as to anybody else, because that read is public and cached by URL.
   */
  it("goes on naming the listing after it has been retired", async () => {
    const created = await guest.post("/bookings").send(input).expect(201);
    const id = (created.body as { id: string }).id;

    expect(bookingSchema.parse(created.body).listing).toEqual({
      title: listingInput.title,
      pricePerNightCents: listingInput.pricePerNightCents,
    });

    await owner.delete(`/listings/${input.listingId}`).expect(204);
    await guest.get(`/listings/${input.listingId}`).expect(404);

    const stay = await guest.get(`/bookings/${id}`).expect(200);

    expect(bookingSchema.parse(stay.body).listing.title).toBe(
      listingInput.title,
    );
  });

  it("books for users only — an admin moderates", async () => {
    await admin.post("/bookings").send(input).expect(403);
  });

  /**
   * No role gate stops a host booking their own nights: hosting is owning a listing, and
   * the owner is a `USER` like any guest. The refusal is read off the listing row instead,
   * under the same lock as the booking.
   */
  it("answers 403 to an account booking its own listing", async () => {
    const response = await owner.post("/bookings").send(input).expect(403);

    expect(apiErrorSchema.parse(response.body).message).toBe(
      "You cannot book your own listing",
    );
    expect(codeOf(response)).toBe("CANNOT_BOOK_OWN_LISTING");
    expect(await stays(admin)).toEqual([]);
  });

  it("rejects a body that does not pass the schema", async () => {
    const response = await guest
      .post("/bookings")
      .send({ ...input, listingId: "not-a-uuid" })
      .expect(400);

    // The error body is part of the contract too: the frontend puts these issues
    // under the matching inputs, so their shape has to be checked, not just the status.
    const error = apiErrorSchema.parse(response.body);

    expect(error.errors).toEqual([
      expect.objectContaining({ path: ["listingId"] }),
    ]);
    expect(codeOf(response)).toBe("VALIDATION_FAILED");
  });

  it("rejects check-out before check-in — the rule lives in the schema", async () => {
    const response = await guest
      .post("/bookings")
      .send({ ...input, from: inDays(14), to: inDays(10) })
      .expect(400);

    expect(issueCodesOf(response)).toEqual(["CHECK_OUT_NOT_AFTER_CHECK_IN"]);
  });

  it("rejects a check-in in the past — the rule lives in the schema", async () => {
    // Two days back, not one: the schema refuses only a day gone everywhere, and until noon
    // UTC yesterday is still today twelve hours west — the listing's zone refuses it instead.
    const response = await guest
      .post("/bookings")
      .send({ ...input, from: inDays(-2), to: inDays(3) })
      .expect(400);

    expect(apiErrorSchema.parse(response.body).errors).toEqual([
      expect.objectContaining({ path: ["from"] }),
    ]);
    expect(issueCodesOf(response)).toEqual(["CHECK_IN_DAY_PAST"]);
  });

  it("names the rule of a day left empty and of one that is not a day", async () => {
    const empty = await guest
      .post("/bookings")
      .send({ ...input, from: "", to: undefined })
      .expect(400);
    const garbled = await guest
      .post("/bookings")
      .send({ ...input, from: "next week" })
      .expect(400);

    expect(issueCodesOf(empty)).toEqual(["DATE_REQUIRED", "DATE_REQUIRED"]);
    expect(issueCodesOf(garbled)).toEqual(["DATE_INVALID"]);
  });

  it("answers 404 for a listing that does not exist", async () => {
    const response = await guest
      .post("/bookings")
      .send({ ...input, listingId: "8c9d0e1f-2a3b-4c5d-9e6f-7a8b9c0d1e2f" })
      .expect(404);

    expect(codeOf(response)).toBe("LISTING_NOT_FOUND");
  });

  /**
   * The one foreign key nothing checks before the insert: the guest is whoever the access
   * token names, and JwtStrategy reads no database, so a deleted account keeps making
   * valid-looking requests until the token expires. The two keys of `bookings` fail with
   * the same Prisma code, and this is what tells them apart — the listing is there.
   */
  it("answers 401 when the account behind the token was deleted mid-session", async () => {
    await app
      .get(PrismaService)
      .user.delete({ where: { email: credentialsFor[Role.USER].email } });

    const response = await guest.post("/bookings").send(input).expect(401);

    expect(apiErrorSchema.parse(response.body).message).toBe(
      "Session no longer exists",
    );
    expect(codeOf(response)).toBe("SESSION_NOT_FOUND");
  });

  it("answers 409 when the dates overlap an existing booking", async () => {
    await guest.post("/bookings").send(input).expect(201);

    const response = await otherGuest
      .post("/bookings")
      .send({ ...input, from: inDays(13), to: inDays(17) })
      .expect(409);

    // A Nest exception carries a message and no per-field issues — the same contract.
    const error = apiErrorSchema.parse(response.body);

    expect(error.errors).toBeUndefined();
    // The guest reads this sentence as it is: it says what happened and what to do, and
    // names no row.
    expect(error.message).toContain("no longer free");
    expect(error.message).not.toContain(input.listingId);
    expect(error.code).toBe("DATES_UNAVAILABLE");
  });

  it("refuses a hold on terms other than the ones the guest was shown, and takes it on the ones they were", async () => {
    const versionOf = (body: unknown): string =>
      listingSchema.parse(body).updatedAt;

    const shown = versionOf(
      (await guest.get(`/listings/${input.listingId}`).expect(200)).body,
    );
    const policySaved = versionOf(
      (
        await owner
          .patch(`/listings/${input.listingId}`)
          .send({ cancellationPolicy: "NON_REFUNDABLE" })
          .expect(200)
      ).body,
    );

    const refused = await guest
      .post("/bookings")
      .send({ ...input, listingUpdatedAt: shown })
      .expect(412);

    expect(apiErrorSchema.parse(refused.body).message).toContain("has changed");
    expect(codeOf(refused)).toBe("LISTING_CHANGED_SINCE_SHOWN");

    // A price is a term as much as the policy: the same version covers both.
    const priceSaved = versionOf(
      (
        await owner
          .patch(`/listings/${input.listingId}`)
          .send({ pricePerNightCents: cents(15_000) })
          .expect(200)
      ).body,
    );

    await guest
      .post("/bookings")
      .send({ ...input, listingUpdatedAt: policySaved })
      .expect(412);

    const created = bookingSchema.parse(
      (
        await guest
          .post("/bookings")
          .send({ ...input, listingUpdatedAt: priceSaved })
          .expect(201)
      ).body,
    );

    expect(created.cancellationPolicy).toBe("NON_REFUNDABLE");
    expect(created.amountCents).toBe(4 * 15_000);
  });

  it("copies the listing's time zone and check-in time onto the stay, and a later change moves no stay", async () => {
    await owner
      .patch(`/listings/${input.listingId}`)
      .send({ timeZone: "Pacific/Honolulu", checkInTime: "16:00" })
      .expect(200);

    const created = bookingSchema.parse(
      (await guest.post("/bookings").send(input).expect(201)).body,
    );

    expect(created).toMatchObject({
      timeZone: "Pacific/Honolulu",
      checkInTime: "16:00",
    });

    await owner
      .patch(`/listings/${input.listingId}`)
      .send({ timeZone: "Europe/Berlin", checkInTime: "12:00" })
      .expect(200);

    expect(
      bookingSchema.parse(
        (await guest.get(`/bookings/${created.id}`).expect(200)).body,
      ),
    ).toMatchObject({ timeZone: "Pacific/Honolulu", checkInTime: "16:00" });
  });

  // The listing's today, read under the lock: whatever UTC says, a night already over where
  // the listing is goes unsold and tonight there is for sale. Each zone's day is read off
  // the clock the run happens at, so the spec holds at any hour.
  it("refuses a check-in day already gone where the listing is, and takes tonight there", async () => {
    const dayIn = (timeZone: string, days: number) =>
      format(
        addDays(parseISO(stayDay({ timeZone }, new Date()), IN_UTC), days),
        "yyyy-MM-dd",
      );

    await owner
      .patch(`/listings/${input.listingId}`)
      .send({ timeZone: "Pacific/Kiritimati" })
      .expect(200);

    const gone = await guest
      .post("/bookings")
      .send({
        ...input,
        from: dayIn("Pacific/Kiritimati", -1),
        to: dayIn("Pacific/Kiritimati", 1),
      })
      .expect(400);

    // The schema's words or the lock's, by the hour the run lands on: the day before
    // Kiritimati's is gone everywhere before noon UTC.
    const refusal = apiErrorSchema.parse(gone.body);

    expect([
      refusal.message,
      ...(refusal.errors ?? []).map((issue) => issue.message),
    ]).toContain(CHECK_IN_DAY_PAST);
    expect([refusal.code, ...issueCodesOf(gone)]).toContain(
      "CHECK_IN_DAY_PAST",
    );

    await owner
      .patch(`/listings/${input.listingId}`)
      .send({ timeZone: "Pacific/Honolulu" })
      .expect(200);

    await guest
      .post("/bookings")
      .send({
        ...input,
        from: dayIn("Pacific/Honolulu", 0),
        to: dayIn("Pacific/Honolulu", 1),
      })
      .expect(201);
  });

  // A form read before the host moved the listing east is stale before its day is past:
  // it is told to read the listing again, which redraws the calendar on the new today.
  // The day before every zone's today passes the schema and is gone in Kiritimati at any
  // hour, which is fourteen hours ahead of UTC and twenty-six of `earliestToday`'s zone.
  it("answers a form read before the listing moved east with 412 rather than with its day gone", async () => {
    const shown = listingSchema.parse(
      (await guest.get(`/listings/${input.listingId}`).expect(200)).body,
    ).updatedAt;
    const moved = listingSchema.parse(
      (
        await owner
          .patch(`/listings/${input.listingId}`)
          .send({ timeZone: "Pacific/Kiritimati" })
          .expect(200)
      ).body,
    ).updatedAt;
    const from = earliestToday();
    const stay = {
      ...input,
      from,
      to: format(addDays(parseISO(from, IN_UTC), 2), "yyyy-MM-dd"),
    };

    await guest
      .post("/bookings")
      .send({ ...stay, listingUpdatedAt: shown })
      .expect(412);

    const gone = await guest
      .post("/bookings")
      .send({ ...stay, listingUpdatedAt: moved })
      .expect(400);

    expect(apiErrorSchema.parse(gone.body).message).toBe(CHECK_IN_DAY_PAST);
    expect(codeOf(gone)).toBe("CHECK_IN_DAY_PAST");
  });

  // The overlap is a pair of strict inequalities, and this is what says so now that the
  // query itself lives in BookingRepository: check-out is the morning the room is free.
  it("lets a stay start on the day another one ends", async () => {
    await guest.post("/bookings").send(input).expect(201);

    await otherGuest
      .post("/bookings")
      .send({ ...input, from: input.to, to: inDays(17) })
      .expect(201);
  });

  it("narrows the list to what each role may see", async () => {
    await guest.post("/bookings").send(input).expect(201);
    await otherGuest
      .post("/bookings")
      .send({ ...input, from: inDays(19), to: inDays(21) })
      .expect(201);

    // A guest sees only their own; the owner of the listing, on the host side, sees both
    // stays booked against it; an admin sees everything there is.
    expect(await stays(guest)).toHaveLength(1);
    expect(await stays(otherGuest)).toHaveLength(1);
    expect(await stays(owner, { side: "HOST" })).toHaveLength(2);
    expect(await stays(admin)).toHaveLength(2);
  });

  it("hands a USER who hosts the side of their stays they ask for", async () => {
    await guest.post("/bookings").send(input).expect(201);

    expect(await stays(owner)).toEqual([]);
    expect(await stays(owner, { side: "HOST" })).toHaveLength(1);
    expect(await stays(guest, { side: "HOST" })).toEqual([]);
    expect(await stays(admin, { side: "HOST" })).toHaveLength(1);
  });

  it("lets one account book someone else's listing and host its own", async () => {
    const own = await guest.post("/listings").send(listingInput).expect(201);
    const ownListingId = (own.body as { id: string }).id;

    await guest.post("/bookings").send(input).expect(201);
    await owner
      .post("/bookings")
      .send({ ...input, listingId: ownListingId })
      .expect(201);

    const [trip] = await stays(guest);
    const [hosted] = await stays(guest, { side: "HOST" });

    expect(trip?.listingId).toBe(input.listingId);
    expect(hosted?.listingId).toBe(ownListingId);
  });

  /**
   * A filter narrows the scope the role gives; it cannot reach around it. `guestId` is the
   * one worth proving, because it names the same column the guest's own scope does — the
   * repository `AND`s the two rather than spreading them, and this is what says so against
   * a real query.
   */
  it("filters inside the scope and never around it", async () => {
    await guest.post("/bookings").send(input).expect(201);
    const otherStay = await otherGuest
      .post("/bookings")
      .send({ ...input, from: inDays(19), to: inDays(21) })
      .expect(201);
    const otherGuestId = bookingSchema.parse(otherStay.body).guestId;

    expect(await stays(guest, { guestId: otherGuestId })).toHaveLength(0);
    expect(await stays(admin, { guestId: otherGuestId })).toHaveLength(1);
  });

  it("filters by the listing, by the status and by a window the stay overlaps", async () => {
    const second = await owner
      .post("/listings")
      .send({ ...listingInput, title: "Cabin by the lake" })
      .expect(201);
    const secondListingId = (second.body as { id: string }).id;

    await guest.post("/bookings").send(input).expect(201);
    const elsewhere = await guest
      .post("/bookings")
      .send({ listingId: secondListingId, from: inDays(30), to: inDays(32) })
      .expect(201);

    expect(await stays(guest, { listingId: secondListingId })).toHaveLength(1);
    expect(await stays(guest, { status: "PENDING_PAYMENT" })).toHaveLength(2);
    expect(await stays(guest, { status: "CANCELLED" })).toHaveLength(0);

    // The window is an overlap and not a bound on the check-in: a stay counts when it
    // touches these dates, which is the same half-open comparison POST /bookings makes.
    expect(
      await stays(guest, { from: inDays(11), to: inDays(12) }),
    ).toHaveLength(1);
    expect(
      await stays(guest, { from: inDays(0), to: inDays(40) }),
    ).toHaveLength(2);
    // Check-out is exclusive on both sides of the comparison: the morning a stay ends is
    // a day it no longer takes.
    expect(await stays(guest, { from: input.to, to: inDays(29) })).toHaveLength(
      0,
    );

    await guest
      .delete(`/bookings/${(elsewhere.body as { id: string }).id}`)
      .expect(204);

    // A cancelled stay stays readable and says so — the status is what changed, not who
    // may see the row.
    expect(await stays(guest, { status: "CANCELLED" })).toHaveLength(1);
  });

  it("orders by the ordering asked for, and pages by the cursor it issues", async () => {
    for (const start of [10, 20, 30]) {
      await guest
        .post("/bookings")
        .send({
          listingId: input.listingId,
          from: inDays(start),
          to: inDays(start + 2),
        })
        .expect(201);
    }

    const checkIns = async (
      search: Record<string, string>,
    ): Promise<string[]> =>
      (await stays(guest, search)).map((stay) => stay.from);

    await expect(checkIns({ sort: "checkInAsc" })).resolves.toEqual([
      inDays(10),
      inDays(20),
      inDays(30),
    ]);
    await expect(checkIns({ sort: "checkInDesc" })).resolves.toEqual([
      inDays(30),
      inDays(20),
      inDays(10),
    ]);
    // `newest` is the default and it is the moment the stay was taken, not the day it
    // starts — these were booked in ascending order of check-in.
    await expect(checkIns({})).resolves.toEqual([
      inDays(30),
      inDays(20),
      inDays(10),
    ]);

    const first = await page(guest, { sort: "checkInAsc", limit: "2" });

    expect(first.items.map((stay) => stay.from)).toEqual([
      inDays(10),
      inDays(20),
    ]);
    expect(first.nextCursor).not.toBeNull();

    const second = await page(guest, {
      sort: "checkInAsc",
      limit: "2",
      cursor: String(first.nextCursor),
    });

    // No row twice and none skipped — what a keyset page buys over an offset that a stay
    // booked in between would shift.
    expect(second.items.map((stay) => stay.from)).toEqual([inDays(30)]);
    expect(second.nextCursor).toBeNull();
    expect(second.previousCursor).toBeDefined();
    const previous = await page(guest, {
      sort: "checkInAsc",
      limit: "2",
      cursor: second.previousCursor ?? "",
    });
    expect(previous.items).toEqual(first.items);
    expect(previous.previousCursor).toBeUndefined();
  });

  /**
   * A cursor names a place in one ordering and in no other, and both refusals are the
   * client's to act on: dropping the cursor starts the pages again, which is exactly what
   * changing the ordering means.
   */
  it("refuses a cursor from another ordering, and one it never issued", async () => {
    await guest.post("/bookings").send(input).expect(201);
    await guest
      .post("/bookings")
      .send({ ...input, from: inDays(19), to: inDays(21) })
      .expect(201);

    const first = await page(guest, { limit: "1" });
    const cursor = String(first.nextCursor);

    const mismatched = await guest
      .get("/bookings")
      .query({ limit: "1", cursor, sort: "oldest" })
      .expect(400);
    const stray = await guest
      .get("/bookings")
      .query({ cursor: "not-a-cursor" })
      .expect(400);

    expect(codeOf(mismatched)).toBe("CURSOR_ORDERING_MISMATCH");
    expect(codeOf(stray)).toBe("CURSOR_MALFORMED");
  });

  it("records each night of a stay at its price, adding up to the amount, in the site's currency", async () => {
    const created = bookingSchema.parse(
      (await guest.post("/bookings").send(input).expect(201)).body,
    );
    const read = bookingDetailSchema.parse(
      (await guest.get(`/bookings/${created.id}`).expect(200)).body,
    );

    expect(read.currency).toBe("usd");
    expect(read.nights.map(({ date }) => date)).toEqual(
      [...Array(4).keys()].map((night) => inDays(10 + night)),
    );
    expect(
      read.nights.reduce((total, night) => total + night.priceCents, 0),
    ).toBe(created.amountCents);
  });

  it("locks the booked property, announces a verified correction, and keeps the address in the guest's confirmed trip history", async () => {
    const address = {
      addressLine1: "2 Harbour Lane",
      postalCode: "0100",
      latitude: 38.7105,
      longitude: -9.1302,
    };
    const listingPath = `/listings/${input.listingId}`;
    await owner.patch(listingPath).send({ address }).expect(200);

    const created = await guest.post("/bookings").send(input).expect(201);
    expect(created.body).not.toHaveProperty("address");
    const { id } = bookingSchema.parse(created.body);
    const path = `/bookings/${id}`;
    const atFirst = {
      ...address,
      city: listingInput.city,
      country: listingInput.country,
    };

    const readAddress = async (agent: Agent) =>
      bookingDetailSchema.parse(
        (
          await agent
            .get(path)
            .expect("Cache-Control", "private, no-store")
            .expect(200)
        ).body,
      ).address;

    expect(await readAddress(guest)).toBeNull();
    expect(await readAddress(owner)).toEqual(atFirst);
    expect(await readAddress(admin)).toEqual(atFirst);
    await otherGuest.get(path).expect(404);

    expect(
      editableListingSchema.parse(
        (await owner.get(`${listingPath}/edit`).expect(200)).body,
      ),
    ).toMatchObject({ locationLocked: true, addressLocked: true });
    const move = {
      city: "Oslo",
      country: "NO",
      address: {
        addressLine1: "3 River Road",
        latitude: 38.7105,
        longitude: -9.1302,
      },
    };
    expect(codeOf(await owner.patch(listingPath).send(move).expect(409))).toBe(
      "LISTING_LOCATION_LOCKED",
    );
    expect(codeOf(await admin.patch(listingPath).send(move).expect(409))).toBe(
      "LISTING_LOCATION_LOCKED",
    );

    const prismaService = app.get(PrismaService);
    await prismaService.booking.update({
      where: { id },
      data: { status: "CONFIRMED", paidAt: new Date() },
    });

    expect(await readAddress(guest)).toEqual(atFirst);
    const corrected = { ...address, addressLine2: "Unit B" };
    expect(
      codeOf(
        await owner.patch(listingPath).send({ address: corrected }).expect(409),
      ),
    ).toBe("LISTING_LOCATION_LOCKED");
    await owner
      .patch(listingPath)
      .send({ city: listingInput.city, address, capacity: 3 })
      .expect(200);

    const record = notificationRecords.recordNotification;
    const rolledBackIds: string[] = [];
    const failBeforeCommit = jest
      .spyOn(notificationRecords, "recordNotification")
      .mockImplementation(async (...args) => {
        const created = await record(...args);
        if (created !== null) rolledBackIds.push(created.notification.id);
        if (args[2].type === "LISTING_ADDRESS_CORRECTED") {
          throw new Error(
            "The owner's address correction notice could not commit",
          );
        }
        return created;
      });
    try {
      await admin.patch(listingPath).send({ address: corrected }).expect(500);
    } finally {
      failBeforeCommit.mockRestore();
    }

    expect(await readAddress(guest)).toEqual(atFirst);
    expect(rolledBackIds).toHaveLength(2);
    expect(
      await prismaService.notification.findMany({
        where: { id: { in: rolledBackIds } },
      }),
    ).toEqual([]);
    expect(
      await prismaService.mailOutbox.findMany({
        where: { id: { in: rolledBackIds } },
      }),
    ).toEqual([]);
    expect(
      await prismaService.pushTask.findMany({
        where: { id: { in: rolledBackIds } },
      }),
    ).toEqual([]);

    await admin.patch(listingPath).send({ address: corrected }).expect(200);
    await admin.patch(listingPath).send({ address: corrected }).expect(200);
    const now = { ...atFirst, ...corrected };
    expect(await readAddress(guest)).toEqual(now);
    const notices = notificationPageSchema.parse(
      (await guest.get("/notifications").expect(200)).body,
    );
    expect(
      notices.items
        .filter((notice) => notice.type === "BOOKING_ADDRESS_CORRECTED")
        .map((notice) => notice.data.bookingId),
    ).toEqual([id]);
    expect(
      notificationPageSchema
        .parse((await owner.get("/notifications").expect(200)).body)
        .items.filter((notice) => notice.type === "LISTING_ADDRESS_CORRECTED")
        .map((notice) => notice.data.listingId),
    ).toEqual([input.listingId]);

    await prismaService.booking.update({
      where: { id },
      data: { from: new Date(inDays(-10)), to: new Date(inDays(-6)) },
    });
    expect(codeOf(await owner.patch(listingPath).send(move).expect(409))).toBe(
      "LISTING_LOCATION_LOCKED",
    );

    // The trip is over: nobody is due at the address, so its owner may correct it again,
    // and nobody is told.
    expect(
      editableListingSchema.parse(
        (await owner.get(`${listingPath}/edit`).expect(200)).body,
      ),
    ).toMatchObject({ locationLocked: true, addressLocked: false });
    const fixedLater = {
      addressLine1: "35 River Road",
      addressLine2: "Unit C",
      latitude: 38.7105,
      longitude: -9.1302,
    };
    await owner.patch(listingPath).send({ address: fixedLater }).expect(200);
    expect(await readAddress(guest)).toEqual(now);
    expect(
      editableListingSchema.parse(
        (await owner.get(`${listingPath}/edit`).expect(200)).body,
      ).address,
    ).toEqual(fixedLater);
    expect(
      notificationPageSchema
        .parse((await guest.get("/notifications").expect(200)).body)
        .items.filter((notice) => notice.type === "BOOKING_ADDRESS_CORRECTED"),
    ).toHaveLength(1);

    // A retired listing is still where the stay is.
    await owner.delete(listingPath).expect(204);
    expect(await readAddress(guest)).toEqual(now);
    expect(
      JSON.stringify((await guest.get("/bookings").expect(200)).body),
    ).not.toContain(address.addressLine1);

    await prismaService.booking.update({
      where: { id },
      data: { status: "CANCELLED" },
    });
    expect(await readAddress(guest)).toBeNull();
    expect(await readAddress(owner)).toEqual(now);
  });

  it("allows support to correct a retired listing for a guest who is still due to arrive", async () => {
    const listingPath = `/listings/${input.listingId}`;
    const { id } = bookingSchema.parse(
      (await guest.post("/bookings").send(input).expect(201)).body,
    );
    await app.get(PrismaService).booking.update({
      where: { id },
      data: { status: "CONFIRMED", paidAt: new Date() },
    });

    await owner.delete(listingPath).expect(204);
    await owner.get(`${listingPath}/edit`).expect(404);
    const editable = editableListingSchema.parse(
      (await admin.get(`${listingPath}/edit`).expect(200)).body,
    );
    expect(editable).toMatchObject({ retired: true, addressLocked: true });

    const address = {
      addressLine1: "10 Harbour Lane",
      latitude: 38.7105,
      longitude: -9.1302,
    };
    await owner.patch(listingPath).send({ address }).expect(404);
    await admin.patch(listingPath).send({ address, capacity: 3 }).expect(404);
    await admin
      .patch(listingPath)
      .send({ address, expectedUpdatedAt: editable.updatedAt })
      .expect(200);
    await admin.get(listingPath).expect(404);
    expect(
      bookingDetailSchema.parse(
        (await guest.get(`/bookings/${id}`).expect(200)).body,
      ).address,
    ).toEqual({
      ...address,
      city: listingInput.city,
      country: listingInput.country,
    });
    expect(
      notificationPageSchema.parse(
        (await owner.get("/notifications").expect(200)).body,
      ).items,
    ).toContainEqual(
      expect.objectContaining({
        type: "LISTING_ADDRESS_CORRECTED",
        data: {
          listingId: input.listingId,
          listingTitle: listingInput.title,
          retired: true,
        },
      }),
    );
  });

  it("keeps the old address and place on a cancelled stay when the listing moves or changes its address", async () => {
    const listingPath = `/listings/${input.listingId}`;
    const before = editableListingSchema.parse(
      (await owner.get(`${listingPath}/edit`).expect(200)).body,
    );
    const { id } = bookingSchema.parse(
      (await guest.post("/bookings").send(input).expect(201)).body,
    );
    await guest.delete(`/bookings/${id}`).expect(204);

    const readAddress = async (agent: Agent) =>
      bookingDetailSchema.parse(
        (await agent.get(`/bookings/${id}`).expect(200)).body,
      ).address;

    const atFirst = {
      ...before.address,
      city: before.city,
      country: before.country,
    };
    expect(await readAddress(owner)).toEqual(atFirst);

    // An unpaid hold locks no place, so the listing can move; the cancelled stay still
    // names where it was.
    await owner
      .patch(listingPath)
      .send({ city: "Oslo", country: "NO", address: before.address })
      .expect(200);
    expect(await readAddress(owner)).toEqual(atFirst);

    await owner
      .patch(listingPath)
      .send({
        address: {
          addressLine1: "3 River Road",
          latitude: 38.7105,
          longitude: -9.1302,
        },
      })
      .expect(200);
    expect(await readAddress(owner)).toEqual(atFirst);
    expect(await readAddress(admin)).toEqual(atFirst);
    expect(await readAddress(guest)).toBeNull();
  });

  it("tells only the guests still to arrive when support corrects the address, and lets the correction reach past stays", async () => {
    const listingPath = `/listings/${input.listingId}`;
    const prismaService = app.get(PrismaService);

    const confirm = (id: string) =>
      prismaService.booking.update({
        where: { id },
        data: { status: "CONFIRMED", paidAt: new Date() },
      });

    // An owner's change pins the address it replaces on a stay no longer ahead.
    const pinned = bookingSchema.parse(
      (
        await otherGuest
          .post("/bookings")
          .send({ ...input, from: inDays(30), to: inDays(32) })
          .expect(201)
      ).body,
    );
    await prismaService.booking.update({
      where: { id: pinned.id },
      data: { status: "CANCELLED" },
    });
    const moved = {
      addressLine1: "4 Quay Street",
      latitude: 38.7105,
      longitude: -9.1302,
    };
    await owner.patch(listingPath).send({ address: moved }).expect(200);

    const ahead = bookingSchema.parse(
      (await guest.post("/bookings").send(input).expect(201)).body,
    );
    const endedEarly = bookingSchema.parse(
      (
        await otherGuest
          .post("/bookings")
          .send({ ...input, from: inDays(20), to: inDays(24) })
          .expect(201)
      ).body,
    );
    await confirm(ahead.id);
    await confirm(endedEarly.id);
    await prismaService.booking.update({
      where: { id: endedEarly.id },
      data: { endedEarlyAt: new Date() },
    });

    expect(
      editableListingSchema.parse(
        (await owner.get(`${listingPath}/edit`).expect(200)).body,
      ),
    ).toMatchObject({ address: moved, addressLocked: true });

    const address = {
      addressLine1: "2 Harbour Lane",
      latitude: 38.7105,
      longitude: -9.1302,
    };
    await admin.patch(listingPath).send({ address }).expect(200);

    const place = { city: listingInput.city, country: listingInput.country };

    const addressOf = async (id: string) =>
      bookingDetailSchema.parse(
        (await owner.get(`/bookings/${id}`).expect(200)).body,
      ).address;

    // The old address was wrong, so a stay over already takes the corrected one; a stay
    // pinned by the owner's earlier change keeps the address the property had then.
    expect(await addressOf(endedEarly.id)).toEqual({ ...address, ...place });
    expect(await addressOf(pinned.id)).toEqual({
      ...listingInput.address,
      ...place,
    });

    const correctedNotices = async (agent: Agent) =>
      notificationPageSchema
        .parse((await agent.get("/notifications").expect(200)).body)
        .items.filter((notice) => notice.type === "BOOKING_ADDRESS_CORRECTED")
        .map((notice) => notice.data.bookingId);

    expect(await correctedNotices(guest)).toEqual([ahead.id]);
    expect(await correctedNotices(otherGuest)).toEqual([]);
  });

  it("releases the location lock when the only booking request expires unpaid", async () => {
    const listingPath = `/listings/${input.listingId}`;
    const held = await guest.post("/bookings").send(input).expect(201);
    const { id } = bookingSchema.parse(held.body);

    await app.get(PrismaService).booking.update({
      where: { id },
      data: { status: "EXPIRED" },
    });

    await owner
      .patch(listingPath)
      .send({ city: "Porto", address: listingInput.address })
      .expect(200);
  });

  it("shows one booking to its guest, to the owner of the listing and to an admin", async () => {
    const created = await guest.post("/bookings").send(input).expect(201);
    const id = (created.body as { id: string }).id;

    for (const agent of [guest, owner, admin]) {
      await agent.get(`/bookings/${id}`).expect(200);
    }

    // 404, not 403: nothing lets a stranger list bookings, so a 403 would be the one way
    // to learn that an id exists at all.
    const hidden = await otherGuest.get(`/bookings/${id}`).expect(404);

    expect(codeOf(hidden)).toBe("BOOKING_NOT_FOUND");
    expect(codeOf(await guest.get("/bookings/not-an-id").expect(400))).toBe(
      "INVALID_ID",
    );
  });

  it("is cancelled by its guest, an admin, or the owner of the listing with a reason", async () => {
    const first = await guest.post("/bookings").send(input).expect(201);
    const id = (first.body as { id: string }).id;

    // The owner may cancel, but owes the guest a reason. A stranger gets the 404 they get
    // for reading it.
    const bare = await owner.delete(`/bookings/${id}`).expect(400);
    const blank = await owner
      .delete(`/bookings/${id}`)
      .send({ reason: "   " })
      .expect(400);

    expect(codeOf(bare)).toBe("CANCELLATION_REASON_REQUIRED");
    // Blank is nothing: the body passes the schema and the service asks for the reason.
    expect(codeOf(blank)).toBe("CANCELLATION_REASON_REQUIRED");
    expect(codeOf(await otherGuest.delete(`/bookings/${id}`).expect(404))).toBe(
      "BOOKING_NOT_FOUND",
    );
    await guest.delete(`/bookings/${id}`).expect(204);

    // Not gone: the row is what phase 5 refunds against, so it keeps answering its guest
    // and says what happened. Cancelling it again is what is refused.
    const cancelled = await guest.get(`/bookings/${id}`).expect(200);

    expect(bookingSchema.parse(cancelled.body).status).toBe("CANCELLED");
    expect(codeOf(await guest.delete(`/bookings/${id}`).expect(404))).toBe(
      "BOOKING_NOT_FOUND",
    );

    const second = await guest.post("/bookings").send(input).expect(201);

    await admin
      .delete(`/bookings/${(second.body as { id: string }).id}`)
      .expect(204);

    const third = await guest.post("/bookings").send(input).expect(201);
    const thirdId = (third.body as { id: string }).id;

    await owner
      .delete(`/bookings/${thirdId}`)
      .send({ reason: "The heating has broken down" })
      .expect(204);

    const declined = bookingSchema.parse(
      (await guest.get(`/bookings/${thirdId}`).expect(200)).body,
    );

    expect(declined).toMatchObject({
      status: "CANCELLED",
      cancelledBy: "host",
      cancellationReason: "The heating has broken down",
    });
  });
});
