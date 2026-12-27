import * as argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

/**
 * What the race is run over: one listing and the guests who want it. Their addresses and
 * their password are spelled again in `booking-rush.ts`, which k6 runs in a runtime of its
 * own with nothing of this repository to import.
 */
const GUESTS = 200;
const PASSWORD = "load-test-password";

const LISTING_ID = "10ad0000-0000-4000-8000-000000000001";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;

  if (connectionString?.endsWith("/booking_load") !== true) {
    throw new Error(
      "The load test writes to its own database only: load/run.sh",
    );
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    const passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const host = await prisma.user.create({
      data: { name: "Load Host", email: "host@load.example", passwordHash },
    });

    await prisma.user.createMany({
      data: Array.from({ length: GUESTS }, (_, index) => ({
        name: `Load Guest ${String(index + 1)}`,
        email: `guest-${String(index + 1)}@load.example`,
        passwordHash,
      })),
    });

    await prisma.listing.create({
      data: {
        id: LISTING_ID,
        ownerId: host.id,
        title: "The room everybody wants",
        description: "One room, two hundred guests and the same two nights.",
        city: "Lisbon",
        country: "PT",
        address: {
          addressLine1: "1 Quay Street",
          latitude: 38.7105,
          longitude: -9.1302,
        },
        mapLatitude: 38.7105,
        mapLongitude: -9.1302,
        pricePerNightCents: 12_000,
        capacity: 2,
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
