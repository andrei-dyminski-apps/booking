import { tz, TZDate } from "@date-fns/tz";
import { PrismaPg } from "@prisma/adapter-pg";
import * as argon2 from "argon2";
import { addDays, addMinutes } from "date-fns";
import {
  cents,
  checkInDayEnd,
  CURRENCY,
  LIVE_SUITE_ACCOUNTS,
  notificationContentSchema,
  NotificationType,
  quoteStay,
} from "@repo/contracts";
import {
  notifyBothSides,
  notifyBothSidesOfCancellation,
} from "../src/booking/application/stay-notices";
import { holdExpiry } from "../src/booking/domain/booking-status";
import {
  checkInData,
  stayMoneyData,
  toReleasedHold,
} from "../src/booking/infrastructure/stay-rows";
import { toIsoDate } from "../src/common/iso-date";
import {
  BookingStatus,
  CancellationPolicy,
  Canceller,
  ConversationSide,
  PhotoStatus,
  Prisma,
  PrismaClient,
  ReviewKind,
  Weekday,
} from "../src/generated/prisma/client";
import { approximateLocation } from "../src/listing/domain/approximate-location";
import { toPricing } from "../src/listing/listing-pricing";
import { seedObjectPrefix } from "../src/photo/domain/photo-keys";
import { discardPhotos } from "../src/photo/infrastructure/photo.repository";
import { photoStorage } from "../src/photo/infrastructure/s3-photo.storage";
import { users, type UserKey } from "./seed/accounts";
import {
  cancelledStays,
  conversations,
  expiredStays,
  pastStays,
  upcomingStays,
  waitlist,
} from "./seed/activity";
import { listingEntries, type ListingKey } from "./seed/listings";
import { readPhotoIndex, type PhotoIndex } from "./seed/photo-index";
import { photoSources } from "./seed/photos";

const connectionString = process.env.DATABASE_URL;
const demoPassword = process.env.DEMO_PASSWORD;
// Set on the live demo, for the browser suite that runs against it; elsewhere usually empty.
const suitePassword = process.env.E2E_LIVE_PASSWORD ?? "";

if (connectionString === undefined) {
  throw new Error("DATABASE_URL is not set — copy .env.example to .env");
}

if (!demoPassword) {
  throw new Error("DEMO_PASSWORD is not set — copy it from .env.example");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

type Stay = (typeof upcomingStays)[number];
type StayState = Pick<
  Prisma.BookingUncheckedCreateInput,
  "status" | "expiresAt" | "cancelledBy" | "cancelledAt" | "cancellationReason"
>;

async function writeSeed(
  tx: Prisma.TransactionClient,
  passwordHash: string,
  suitePasswordHash: string | null,
  photoIndex: PhotoIndex,
  now: Date,
): Promise<void> {
  const utc = { in: tz("UTC") };

  const inDays = (days: number): Date =>
    TZDate.tz("UTC", toIsoDate(addDays(now, days, utc)));

  // Bookings and conversations restrict their listings, and listings restrict their owners.
  // Removing the users also removes their sessions and notifications.
  await tx.booking.deleteMany();
  await tx.conversation.deleteMany();
  // The photos hosts uploaded leave objects behind, which the API's sweep then deletes.
  await discardPhotos(tx, Prisma.sql`TRUE`);
  await tx.listing.deleteMany();
  await tx.user.deleteMany();
  await tx.mailOutbox.deleteMany();
  await tx.pushTask.deleteMany();
  await tx.pushEndpointHold.deleteMany();

  const userIds = new Map<string, string>();

  for (const [index, [key, user]] of Object.entries(users).entries()) {
    const row = await tx.user.create({
      data: {
        createdAt: inDays(-200 + index),
        ...user,
        passwordHash,
        isDemo: true,
      },
    });

    userIds.set(key, row.id);
  }

  // Deleted above with everybody else, and the suite cannot register them again: a
  // registration completes by email, which these addresses do not receive.
  if (suitePasswordHash !== null) {
    await tx.user.createMany({
      data: Object.values(LIVE_SUITE_ACCOUNTS).map((account) => ({
        ...account,
        passwordHash: suitePasswordHash,
      })),
    });
  }

  function userId(key: UserKey): string {
    const id = userIds.get(key);

    if (id === undefined) {
      throw new Error(`The demo account "${key}" was not written`);
    }

    return id;
  }

  const rooms = new Map<
    string,
    Prisma.ListingGetPayload<{
      include: { weekdayPrices: true; datePrices: true };
    }>
  >();

  for (const [
    index,
    [
      key,
      { owner, weekdayPrices = {}, datePrices = [], retiredInDays, ...listing },
    ],
  ] of listingEntries.entries()) {
    const location = approximateLocation(listing.address, Math.random);
    const row = await tx.listing.create({
      data: {
        ...listing,
        mapLatitude: location.latitude,
        mapLongitude: location.longitude,
        ownerId: userId(owner),
        createdAt: inDays(-150 + index),
        deletedAt: retiredInDays === undefined ? null : inDays(retiredInDays),
        weekdayPrices: {
          create: Object.values(Weekday).flatMap((weekday) => {
            const priceCents = weekdayPrices[weekday];

            return priceCents === undefined ? [] : [{ weekday, priceCents }];
          }),
        },
        datePrices: {
          create: datePrices.map((entry) => ({
            date: inDays(entry.inDays),
            priceCents: entry.priceCents,
          })),
        },
      },
      include: { weekdayPrices: true, datePrices: true },
    });

    rooms.set(key, row);
  }

  // Only the pictures the bucket holds: without one, the demo is a demo without photos.
  await tx.listingPhoto.createMany({
    data: photoSources.flatMap(({ name, listing }, position) => {
      const measured = photoIndex[name];

      return measured === undefined
        ? []
        : [
            {
              listingId: listingOf(listing).id,
              // Of all the pictures: a listing's follow one another, and gaps are fine.
              position,
              status: PhotoStatus.READY,
              objectPrefix: seedObjectPrefix(name),
              ...measured,
            },
          ];
    }),
  });

  function listingOf(key: ListingKey) {
    const listing = rooms.get(key);

    if (listing === undefined) {
      throw new Error(`The demo listing "${key}" was not written`);
    }

    return listing;
  }

  async function createStay(
    stay: Stay,
    createdAt: Date,
    state: StayState = {},
  ) {
    const listing = listingOf(stay.listing);
    const from = inDays(stay.from);
    const to = inDays(stay.to);
    const discountBps = stay.nonRefundable
      ? listing.nonRefundableDiscountBps
      : null;

    if (stay.nonRefundable && discountBps === null) {
      throw new Error(
        `Demo listing "${stay.listing}" offers no non-refundable rate`,
      );
    }

    const quote = quoteStay(
      {
        pricePerNightCents: cents(listing.pricePerNightCents),
        pricing: toPricing(listing.weekdayPrices, listing.datePrices),
      },
      toIsoDate(from),
      toIsoDate(to),
      discountBps,
    );
    const booking = await tx.booking.create({
      data: {
        listingId: listing.id,
        guestId: userId(stay.guest),
        from,
        to,
        createdAt,
        ...stayMoneyData(quote),
        cancellationPolicy: stay.nonRefundable
          ? CancellationPolicy.NON_REFUNDABLE
          : listing.cancellationPolicy,
        ...checkInData({
          from: toIsoDate(from),
          timeZone: listing.timeZone,
          checkInTime: listing.checkInTime,
        }),
        status: BookingStatus.CONFIRMED,
        ...state,
      },
    });

    return { ...booking, listing };
  }

  for (const [index, stay] of upcomingStays.entries()) {
    await createStay(stay, addMinutes(inDays(-5), index));
  }

  for (const [index, stay] of pastStays.entries()) {
    const booking = await createStay(
      stay,
      addMinutes(inDays(stay.from - 14), index),
    );
    const createdAt = inDays(stay.to + 1);
    const reviews = [];

    if (stay.byGuest !== undefined) {
      reviews.push({
        ...stay.byGuest,
        kind: ReviewKind.LISTING,
        createdAt,
        bookingId: booking.id,
      });
    }
    if (stay.byOwner !== undefined) {
      reviews.push({
        ...stay.byOwner,
        kind: ReviewKind.GUEST,
        createdAt,
        bookingId: booking.id,
      });
    }

    await tx.review.createMany({ data: reviews });
  }

  // Write inbox entries directly. The live notification service also dispatches deliveries.
  const inboxAt = (createdAt: Date, readAt: Date | null) => ({
    async notify(userId: string, content: unknown) {
      const { type, data } = notificationContentSchema.parse(content);

      await tx.notification.create({
        data: { userId, type, data, createdAt, readAt },
      });
    },
  });

  for (const [index, stay] of cancelledStays.entries()) {
    const cancelledAt = addMinutes(inDays(-stay.daysAgo), 12 * 60 + index);
    const booking = await createStay(stay, addMinutes(inDays(-6), index), {
      status: BookingStatus.CANCELLED,
      cancelledAt,
      cancelledBy: stay.cancelledBy,
      cancellationReason: stay.reason ?? null,
    });
    const readAt = stay.daysAgo > 2 ? addMinutes(cancelledAt, 30) : null;

    await notifyBothSidesOfCancellation(
      inboxAt(cancelledAt, readAt),
      {
        ...toReleasedHold(booking),
        notice: {
          cancelledBy: stay.cancelledBy,
          reason: booking.cancellationReason,
          refundCents: null,
          currency: CURRENCY,
        },
      },
      stay.cancelledBy === Canceller.guest
        ? booking.guestId
        : booking.listing.ownerId,
    );
  }

  for (const [index, stay] of expiredStays.entries()) {
    const createdAt = addMinutes(inDays(-stay.daysAgo), 10 * 60 + index);
    const expiresAt = holdExpiry(createdAt);
    const booking = await createStay(stay, createdAt, {
      status: BookingStatus.EXPIRED,
      expiresAt,
    });
    const readAt = stay.daysAgo > 2 ? addMinutes(expiresAt, 30) : null;

    await notifyBothSides(
      inboxAt(expiresAt, readAt),
      NotificationType.BOOKING_EXPIRED,
      toReleasedHold(booking),
    );
  }

  await tx.waitlistEntry.createMany({
    data: waitlist.map((entry, index) => {
      const listing = listingOf(entry.listing);
      const from = inDays(entry.from);

      return {
        listingId: listing.id,
        userId: userId(entry.user),
        from,
        to: inDays(entry.to),
        checkInDayEndsAt: checkInDayEnd(listing, toIsoDate(from)),
        createdAt: addMinutes(inDays(-1), index),
      };
    }),
  });

  // One minute between messages, oldest first, so the threads read in fixture order.
  let minutesAgo = conversations.reduce(
    (total, conversation) => total + conversation.messages.length,
    0,
  );

  for (const conversation of conversations) {
    const messages = conversation.messages.map((message) => ({
      ...message,
      createdAt: addMinutes(now, -minutesAgo--),
    }));
    const first = messages.at(0);
    const last = messages.at(-1);

    if (first === undefined || last === undefined) {
      throw new Error("A demo conversation needs at least one message");
    }

    const readAt = (side: ConversationSide): Date | null =>
      conversation.unreadFor === side
        ? (messages.findLast((message) => message.sender === side)?.createdAt ??
          null)
        : last.createdAt;

    await tx.conversation.create({
      data: {
        listingId: listingOf(conversation.listing).id,
        guestId: userId(conversation.guest),
        createdAt: first.createdAt,
        lastMessageAt: last.createdAt,
        lastMessageBody: last.body,
        lastMessageSender: last.sender,
        guestReadAt: readAt(ConversationSide.GUEST),
        hostReadAt: readAt(ConversationSide.HOST),
        messages: { create: messages },
      },
    });
  }
}

async function main(password: string): Promise<void> {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const suitePasswordHash =
    suitePassword === ""
      ? null
      : await argon2.hash(suitePassword, { type: argon2.argon2id });

  const photoIndex = await readPhotoIndex(photoStorage());

  // Keep the previous dataset if a fixture fails during replacement.
  await prisma.$transaction(
    (tx) =>
      writeSeed(tx, passwordHash, suitePasswordHash, photoIndex, new Date()),
    { timeout: 30_000 },
  );

  const retired = listingEntries.filter(
    ([, listing]) => listing.retiredInDays !== undefined,
  ).length;
  console.log(
    `Seeded users: ${Object.values(users)
      .map((user) => `${user.name} <${user.email}>`)
      .join(", ")}`,
  );
  console.log(
    suitePasswordHash === null
      ? "Live browser suite accounts: skipped, E2E_LIVE_PASSWORD is not set"
      : `Live browser suite accounts: ${Object.values(LIVE_SUITE_ACCOUNTS)
          .map(({ email }) => email)
          .join(", ")}`,
  );
  console.log(
    `Seeded listings: ${listingEntries.length - retired} open, ${retired} retired`,
  );
  console.log(
    Object.keys(photoIndex).length === 0
      ? "Seeded photos: none, the bucket holds no pictures of the demo — pnpm photos:seed puts them there"
      : `Seeded photos: ${photoSources.filter(({ name }) => name in photoIndex).length} of ${photoSources.length}`,
  );
  console.log(
    `Seeded stays: ${upcomingStays.length} upcoming, ${pastStays.length} finished, ${cancelledStays.length} cancelled, ${expiredStays.length} expired`,
  );
  console.log(
    `Seeded conversations: ${conversations.length}, waitlist entries: ${waitlist.length}`,
  );
}

void main(demoPassword)
  .then(() => prisma.$disconnect())
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
