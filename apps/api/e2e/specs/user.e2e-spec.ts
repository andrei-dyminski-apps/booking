import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import request from "supertest";
import { App } from "supertest/types";
import {
  Role,
  apiErrorSchema,
  managedUserDetailSchema,
  managedUserSchema,
  userPageSchema,
  type UserPage,
} from "@repo/contracts";
import { AppModule } from "../../src/app.module";
import { PrismaService } from "../../src/prisma/prisma.service";
import { resetDatabase } from "../support/database";
import { inDays } from "../support/dates";
import {
  credentialsFor,
  hostCredentials,
  signIn,
  signInAs,
  type Agent,
} from "../support/session";
import { hasCode, issueCodesOf } from "../support/api-error";

describe("UserController (e2e)", () => {
  let app: INestApplication<App>;
  let guest: Agent;
  let owner: Agent;
  let admin: Agent;

  const idOf = async (email: string): Promise<string> =>
    (
      await app
        .get(PrismaService)
        .user.findUniqueOrThrow({ where: { email }, select: { id: true } })
    ).id;

  const page = async (query = ""): Promise<UserPage> => {
    const response = await admin.get(`/users${query}`).expect(200);

    return userPageSchema.parse(response.body);
  };

  const emails = (answer: UserPage): string[] =>
    answer.items.map((user) => user.email);

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    await resetDatabase(app);

    guest = await signInAs(app, Role.USER);
    owner = await signIn(app, hostCredentials);
    admin = await signInAs(app, Role.ADMIN);
  });

  afterEach(async () => {
    await app.close();
  });

  it("is the admin's alone", async () => {
    const refused = await guest.get("/users").expect(403);

    // The guard's refusal names the rule and the roles the route wanted.
    expect(apiErrorSchema.parse(refused.body)).toMatchObject({
      code: "ROLE_NOT_ALLOWED",
      params: { roles: ["ADMIN"] },
    });

    await owner.get("/users").expect(403);
    await request(app.getHttpServer()).get("/users").expect(401);

    const guestId = await idOf(credentialsFor.USER.email);

    await owner.patch(`/users/${guestId}`).send({ blocked: true }).expect(403);
    await owner.get(`/users/${guestId}`).expect(403);
  });

  it("reads one account with the stays it took and the listings it still offers", async () => {
    const listing = {
      description: "Two rooms under the roof and a wall of glass.",
      city: "Lisbon",
      country: "PT",
      address: {
        addressLine1: "1 Quay Street",
        latitude: 38.7105,
        longitude: -9.1302,
      },
      pricePerNightCents: 12_000,
      capacity: 4,
    };
    const kept = await owner
      .post("/listings")
      .send({ ...listing, title: "Loft" })
      .expect(201);
    const retired = await owner
      .post("/listings")
      .send({ ...listing, title: "Attic" })
      .expect(201);
    await owner
      .delete(`/listings/${(retired.body as { id: string }).id}`)
      .expect(204);
    await guest
      .post("/bookings")
      .send({
        listingId: (kept.body as { id: string }).id,
        from: inDays(10),
        to: inDays(12),
      })
      .expect(201);

    const ownerId = await idOf(hostCredentials.email);
    const guestId = await idOf(credentialsFor.USER.email);

    expect(
      managedUserDetailSchema.parse(
        (await admin.get(`/users/${ownerId}`).expect(200)).body,
      ),
    ).toMatchObject({ role: Role.USER, bookingCount: 0, listingCount: 1 });
    expect(
      managedUserDetailSchema.parse(
        (await admin.get(`/users/${guestId}`).expect(200)).body,
      ),
    ).toMatchObject({ role: Role.USER, bookingCount: 1, listingCount: 0 });
  });

  it("answers 404 for an unknown account and 400 for an id that is not one", async () => {
    await admin
      .get("/users/0b6f7f6e-2f4c-4a52-9a5e-8f1f6d2c3b4a")
      .expect(404)
      .expect(hasCode("USER_NOT_FOUND"));
    await admin
      .get("/users/not-an-id")
      .expect(400)
      .expect(hasCode("INVALID_ID"));
  });

  it("pages every account, newest first, and back the other way", async () => {
    const first = await page("?limit=2");

    expect(emails(first)).toEqual([
      credentialsFor.ADMIN.email,
      hostCredentials.email,
    ]);
    expect(first.nextCursor).not.toBeNull();

    const second = await page(
      `?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? "")}`,
    );

    expect(emails(second)).toEqual([credentialsFor.USER.email]);
    expect(second.nextCursor).toBeNull();
    expect(second.previousCursor).toBeDefined();
    const previous = await page(
      `?limit=2&cursor=${encodeURIComponent(second.previousCursor ?? "")}`,
    );
    expect(emails(previous)).toEqual(emails(first));
    expect(previous.previousCursor).toBeUndefined();

    expect(emails(await page("?sort=oldest"))).toEqual([
      credentialsFor.USER.email,
      hostCredentials.email,
      credentialsFor.ADMIN.email,
    ]);
  });

  it("filters by role, by a part of the name or the address, and by whether the account is blocked", async () => {
    expect(emails(await page("?role=ADMIN"))).toEqual([
      credentialsFor.ADMIN.email,
    ]);
    const mixedCaseEmail = "E2E-Owner@example.com";
    await app.get(PrismaService).user.update({
      where: { email: hostCredentials.email },
      data: { email: mixedCaseEmail },
    });
    // Any part of it, in any case: what an admin remembers of an address.
    expect(emails(await page("?email=E2E-OWN"))).toEqual([mixedCaseEmail]);
    // Taken as written: `LIKE` would read these two as wildcards and match every address.
    expect(emails(await page("?email=%25"))).toEqual([]);
    expect(emails(await page("?email=e2e_"))).toEqual([]);
    // A name is stored as typed, so it is the match that ignores the case.
    expect(emails(await page("?name=e2e%20own"))).toEqual([mixedCaseEmail]);
    expect(emails(await page("?name=%25"))).toEqual([]);

    const guestId = await idOf(credentialsFor.USER.email);

    await admin.patch(`/users/${guestId}`).send({ blocked: true }).expect(200);

    expect(emails(await page("?status=BLOCKED"))).toEqual([
      credentialsFor.USER.email,
    ]);
    expect(emails(await page("?status=ACTIVE"))).not.toContain(
      credentialsFor.USER.email,
    );
  });

  it("refuses a filter the contract refuses, and a cursor it did not issue", async () => {
    await admin.get("/users?role=SUPERUSER").expect(400);
    await admin
      .get("/users?email=%20%20")
      .expect(400)
      .expect((response) => {
        expect(issueCodesOf(response)).toEqual(["EMAIL_FILTER_REQUIRED"]);
      });
    await admin
      .get("/users?name=%20%20")
      .expect(400)
      .expect((response) => {
        expect(issueCodesOf(response)).toEqual(["NAME_FILTER_REQUIRED"]);
      });
    await admin
      .get(`/users?name=${"n".repeat(101)}`)
      .expect(400)
      .expect((response) => {
        expect(issueCodesOf(response)).toEqual(["NAME_FILTER_TOO_LONG"]);
      });
    await admin
      .get(`/users?email=${"e".repeat(255)}`)
      .expect(400)
      .expect((response) => {
        expect(issueCodesOf(response)).toEqual(["EMAIL_FILTER_TOO_LONG"]);
      });
    await admin
      .get("/users?cursor=not-a-cursor")
      .expect(400)
      .expect(hasCode("CURSOR_MALFORMED"));
  });

  it("blocks an account: no refresh, no new sign-in, and `/auth/me` reads it as signed out", async () => {
    const guestId = await idOf(credentialsFor.USER.email);

    const response = await admin
      .patch(`/users/${guestId}`)
      .send({ blocked: true })
      .expect(200);

    expect(managedUserSchema.parse(response.body).blockedAt).not.toBeNull();

    // `/auth/me` first: the failed refresh below clears the agent's cookies, and a request
    // without an access token is a 401 from the guard, whatever the row says.
    await guest.get("/auth/me").expect(401);
    await guest.post("/auth/refresh").expect(401);
    await request(app.getHttpServer())
      .post("/auth/login")
      .send(credentialsFor.USER)
      .expect(403);
    // The block is news only to whoever already has the password.
    await request(app.getHttpServer())
      .post("/auth/login")
      .send({ ...credentialsFor.USER, password: "wrong-password" })
      .expect(401);

    expect(
      await app
        .get(PrismaService)
        .refreshToken.count({ where: { userId: guestId } }),
    ).toBe(0);
  });

  it("keeps the moment an account was first blocked, and unblocks it", async () => {
    const guestId = await idOf(credentialsFor.USER.email);

    const first = await admin
      .patch(`/users/${guestId}`)
      .send({ blocked: true })
      .expect(200);
    const again = await admin
      .patch(`/users/${guestId}`)
      .send({ blocked: true })
      .expect(200);

    expect(managedUserSchema.parse(again.body).blockedAt).toBe(
      managedUserSchema.parse(first.body).blockedAt,
    );

    const reopened = await admin
      .patch(`/users/${guestId}`)
      .send({ blocked: false })
      .expect(200);

    expect(managedUserSchema.parse(reopened.body).blockedAt).toBeNull();
    await request(app.getHttpServer())
      .post("/auth/login")
      .send(credentialsFor.USER)
      .expect(200);
  });

  it("refuses a change from an admin who has been demoted or blocked since signing in", async () => {
    const adminId = await idOf(credentialsFor.ADMIN.email);
    const guestId = await idOf(credentialsFor.USER.email);
    const prismaService = app.get(PrismaService);

    // The token in the agent still says ADMIN, and the guard believes it; the row does not.
    for (const data of [{ role: Role.USER }, { blockedAt: new Date() }]) {
      await prismaService.user.update({
        where: { id: adminId },
        data: { role: Role.ADMIN, blockedAt: null, ...data },
      });

      const refused = await admin
        .patch(`/users/${guestId}`)
        .send({ blocked: true })
        .expect(403);

      // The token's role passed the guard; it is the row that no longer says admin.
      expect(apiErrorSchema.parse(refused.body).code).toBe(
        "NOT_AN_ADMIN_ANYMORE",
      );
      expect(
        await prismaService.user.findUniqueOrThrow({ where: { id: guestId } }),
      ).toMatchObject({ blockedAt: null });
      expect(
        await prismaService.refreshToken.count({ where: { userId: guestId } }),
      ).toBeGreaterThan(0);
    }
  });

  it("refuses to block an admin's account, the caller's own included, a role change, an empty change and an unknown id", async () => {
    const second = await signInAs(app, Role.ADMIN, {
      name: "E2E Second Admin",
      email: "e2e-admin-2@example.com",
      password: "password123",
    });
    const adminId = await idOf(credentialsFor.ADMIN.email);
    const secondId = await idOf("e2e-admin-2@example.com");

    for (const [actor, target] of [
      [admin, adminId],
      [admin, secondId],
      [second, adminId],
    ] as const) {
      await actor
        .patch(`/users/${target}`)
        .send({ blocked: true })
        .expect(403)
        .expect(hasCode("ADMIN_ACCOUNT_CANNOT_BE_BLOCKED"));
    }
    expect(
      await app
        .get(PrismaService)
        .user.count({ where: { role: Role.ADMIN, blockedAt: null } }),
    ).toBe(2);

    const guestId = await idOf(credentialsFor.USER.email);

    await admin.patch(`/users/${guestId}`).send({}).expect(400);
    await admin
      .patch(`/users/${guestId}`)
      .send({ role: Role.ADMIN })
      .expect(400);
    await admin
      .patch(`/users/${guestId}`)
      .send({ blocked: false, role: Role.ADMIN })
      .expect(400);
    await admin
      .patch("/users/0b6f7f6e-2f4c-4a52-9a5e-8f1f6d2c3b4a")
      .send({ blocked: true })
      .expect(404)
      .expect(hasCode("USER_NOT_FOUND"));
    await admin
      .patch("/users/not-an-id")
      .send({ blocked: true })
      .expect(400)
      .expect(hasCode("INVALID_ID"));
  });
});
