import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { subHours, subMinutes } from "date-fns";
import request from "supertest";
import { App } from "supertest/types";
import {
  MAX_LISTING_PHOTOS,
  PHOTO_FILES,
  PhotoFailure,
  PhotoStatus,
  Role,
  editableListingSchema,
  listingDetailSchema,
  listingPageSchema,
  listingPhotoListSchema,
  photoPath,
  photoUploadSchema,
  type CreateListingInput,
  type ListingPhoto,
  type PhotoUpload,
} from "@repo/contracts";
import { AppModule } from "../../src/app.module";
import { cents } from "../../src/payment/domain/money";
import { PhotoProcessingService } from "../../src/photo/application/photo-processing.service";
import { PhotoStorage } from "../../src/photo/application/ports/photo-storage";
import { uploadKey, variantKey } from "../../src/photo/domain/photo-keys";
import { PrismaService } from "../../src/prisma/prisma.service";
import { hasCode, issueCodesOf } from "../support/api-error";
import { resetDatabase } from "../support/database";
import { EventStream } from "../support/event-stream";
import { resetQueue } from "../support/queue";
import {
  hostCredentials,
  signIn,
  signInAs,
  testCredentials,
  type Agent,
} from "../support/session";
import { waitUntil } from "../support/wait-until";

const input: CreateListingInput = {
  title: "Loft above the harbour",
  description: "Two rooms under the roof and a wall of glass facing the water.",
  city: "Bergen",
  country: "NO",
  address: {
    addressLine1: "1 Quay Street",
    latitude: 38.7105,
    longitude: -9.1302,
  },
  pricePerNightCents: cents(12_000),
  capacity: 4,
};

const fixture = (name: string): Promise<Buffer> =>
  readFile(join(__dirname, "../../src/photo/fixtures", name));

describe("PhotoController (e2e)", () => {
  let app: INestApplication<App>;
  let prismaService: PrismaService;
  let photoStorage: PhotoStorage;
  let owner: Agent;
  let stranger: Agent;
  let listingId: string;

  const anyone = (): request.Agent => request(app.getHttpServer());

  /** An address for `file`, as the form asks for one. */
  const ask = async (file: Buffer, by = owner): Promise<PhotoUpload> => {
    const response = await by
      .post(`/listings/${listingId}/photos`)
      .send({ contentType: "image/jpeg", sizeBytes: file.length })
      .expect(201);

    return photoUploadSchema.parse(response.body);
  };

  /** What the browser does with it: the bucket is sent the bytes, not the API. */
  const put = (
    uploadUrl: string,
    file: Buffer,
    contentType = "image/jpeg",
  ): Promise<Response> =>
    fetch(uploadUrl, {
      method: "PUT",
      headers: { "content-type": contentType },
      body: new Uint8Array(file),
    });

  const photosOf = async (): Promise<ListingPhoto[]> => {
    const response = await owner.get(`/listings/${listingId}/edit`).expect(200);

    return editableListingSchema.parse(response.body).photos;
  };

  const settled = async (photoId: string): Promise<ListingPhoto> => {
    let photo: ListingPhoto | undefined;

    await waitUntil(async () => {
      photo = (await photosOf()).find(({ id }) => id === photoId);

      return (
        photo?.status === PhotoStatus.READY ||
        photo?.status === PhotoStatus.FAILED
      );
    });

    if (photo === undefined) throw new Error("The photo is gone");

    return photo;
  };

  /** A photo from the form to the visitor's screen. */
  const upload = async (name = "gps.jpg"): Promise<ListingPhoto> => {
    const file = await fixture(name);
    const { photo, uploadUrl } = await ask(file);

    expect((await put(uploadUrl, file)).status).toBe(200);
    await owner.post(`/photos/${photo.id}/uploaded`).expect(204);

    return settled(photo.id);
  };

  const exists = async (key: string): Promise<boolean> => {
    const object = await photoStorage.read(key);

    object?.body.destroy();

    return object !== null;
  };

  /** What the sweep would find once the addresses given out have expired. */
  const sweepLater = async (): Promise<void> => {
    await prismaService.photoDeletion.updateMany({
      data: { availableAt: subMinutes(new Date(), 1) },
    });
    await app.get(PhotoProcessingService).sweep();
  };

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    await resetDatabase(app);
    await resetQueue(app);

    prismaService = app.get(PrismaService);
    photoStorage = app.get(PhotoStorage);
    owner = await signIn(app, hostCredentials);
    stranger = await signIn(app, testCredentials);

    const created = await owner.post("/listings").send(input).expect(201);

    listingId = (created.body as { id: string }).id;
  });

  afterEach(async () => {
    await app.close();
  });

  it("takes a photo from the form to a visitor's screen", async () => {
    const file = await fixture("gps.jpg");
    const { photo, uploadUrl } = await ask(file);

    expect(photo.status).toBe(PhotoStatus.PENDING);
    // Not a visitor's business until it can be shown.
    await anyone().get(photoPath(photo.id, "480.webp")).expect(404);

    const stream = await EventStream.openAs(app, hostCredentials);

    try {
      expect((await stream.next()).type).toBe("sync");
      expect((await put(uploadUrl, file)).status).toBe(200);
      await owner.post(`/photos/${photo.id}/uploaded`).expect(204);

      const event = await stream.next();

      expect(event).toMatchObject({
        type: "listing.photo",
        listingId,
        photo: { id: photo.id, status: PhotoStatus.READY, width: 1200 },
      });
    } finally {
      stream.close();
    }

    // The announcement follows the write, so everybody reads it by now.
    const detail = listingDetailSchema.parse(
      (await anyone().get(`/listings/${listingId}`).expect(200)).body,
    );
    const page = listingPageSchema.parse(
      (await anyone().get("/listings").expect(200)).body,
    );

    expect(detail.photos.map(({ id }) => id)).toEqual([photo.id]);
    expect(detail.cover?.id).toBe(photo.id);
    expect(page.items[0]?.cover).toEqual(detail.cover);

    for (const variant of PHOTO_FILES) {
      const response = await anyone()
        .get(photoPath(photo.id, variant))
        .expect(200)
        .expect("cache-control", "public, max-age=31536000, immutable")
        .expect("content-type", `image/${variant.split(".")[1] ?? ""}`);

      expect(Number(response.headers["content-length"])).toBeGreaterThan(0);
    }

    await sweepLater();
    await expect(exists(uploadKey(photo.id))).resolves.toBe(false);
    await expect(
      exists(variantKey(`photos/${photo.id}`, "480.webp")),
    ).resolves.toBe(true);
  });

  it("gives out an address that takes the file that was named and no other", async () => {
    const file = await fixture("gps.jpg");
    const { photo, uploadUrl } = await ask(file);

    expect((await put(uploadUrl, Buffer.concat([file, file]))).status).toBe(
      403,
    );
    expect((await put(uploadUrl, file, "text/html")).status).toBe(403);
    await expect(exists(uploadKey(photo.id))).resolves.toBe(false);
  });

  it("tells the host of a file that is no picture, and of one never sent", async () => {
    await expect(upload("text.jpg")).resolves.toMatchObject({
      status: PhotoStatus.FAILED,
      failure: PhotoFailure.NOT_A_PICTURE,
    });

    const { photo } = await ask(Buffer.from("never sent"));

    await owner.post(`/photos/${photo.id}/uploaded`).expect(204);
    await expect(settled(photo.id)).resolves.toMatchObject({
      failure: PhotoFailure.UPLOAD_MISSING,
    });

    const detail = listingDetailSchema.parse(
      (await anyone().get(`/listings/${listingId}`).expect(200)).body,
    );

    expect(detail).toMatchObject({ cover: null, photos: [] });
  });

  it("refuses a file by the rules the form knows, without a photo of it", async () => {
    const response = await owner
      .post(`/listings/${listingId}/photos`)
      .send({ contentType: "image/heic", sizeBytes: 16 * 1024 * 1024 })
      .expect(400);

    expect(issueCodesOf(response)).toEqual([
      "PHOTO_TYPE_UNSUPPORTED",
      "PHOTO_TOO_LARGE",
    ]);
    await expect(photosOf()).resolves.toEqual([]);
  });

  it("lets nobody else near a listing's photos, an admin aside", async () => {
    const { photo } = await ask(Buffer.from("x"));
    const file = { contentType: "image/jpeg", sizeBytes: 1 };

    await anyone().post(`/listings/${listingId}/photos`).send(file).expect(401);
    await stranger
      .post(`/listings/${listingId}/photos`)
      .send(file)
      .expect(404)
      .expect(hasCode("LISTING_NOT_FOUND"));
    await stranger
      .patch(`/listings/${listingId}/photos/order`)
      .send({ photoIds: [photo.id] })
      .expect(404)
      .expect(hasCode("LISTING_NOT_FOUND"));
    await stranger
      .post(`/photos/${photo.id}/uploaded`)
      .expect(404)
      .expect(hasCode("PHOTO_NOT_FOUND"));
    await stranger
      .delete(`/photos/${photo.id}`)
      .expect(404)
      .expect(hasCode("PHOTO_NOT_FOUND"));
    await expect(photosOf()).resolves.toHaveLength(1);

    const admin = await signInAs(app, Role.ADMIN);

    await admin.delete(`/photos/${photo.id}`).expect(204);
    await expect(photosOf()).resolves.toEqual([]);
  });

  it("stops at the last place, whichever of two tabs takes it", async () => {
    await prismaService.listingPhoto.createMany({
      data: Array.from({ length: MAX_LISTING_PHOTOS - 1 }, (_, position) => {
        const id = randomUUID();

        return { id, listingId, position, objectPrefix: `photos/${id}` };
      }),
    });

    const file = { contentType: "image/jpeg", sizeBytes: 1 };
    const answers = await Promise.all(
      Array.from({ length: 5 }, () =>
        owner.post(`/listings/${listingId}/photos`).send(file),
      ),
    );

    expect(answers.map(({ status }) => status).sort()).toEqual([
      201, 403, 403, 403, 403,
    ]);
    await expect(photosOf()).resolves.toHaveLength(MAX_LISTING_PHOTOS);
    await owner
      .post(`/listings/${listingId}/photos`)
      .send(file)
      .expect(403)
      .expect(hasCode("PHOTO_LIMIT_REACHED"));
  });

  it("puts photos in order, and refuses an order that is not of these", async () => {
    const ids: string[] = [];

    for (let count = 0; count < 3; count += 1) {
      ids.push((await ask(Buffer.from("x"))).photo.id);
    }

    const [first = "", second = "", third = ""] = ids;

    const order = (photoIds: string[]): request.Test =>
      owner.patch(`/listings/${listingId}/photos/order`).send({ photoIds });

    const response = await order([third, first, second]).expect(200);

    expect(
      listingPhotoListSchema.parse(response.body).map(({ id }) => id),
    ).toEqual([third, first, second]);
    expect((await photosOf()).map(({ id }) => id)).toEqual([
      third,
      first,
      second,
    ]);

    await order([third, first])
      .expect(409)
      .expect(hasCode("PHOTO_ORDER_OUTDATED"));
    await order([third, first, randomUUID()])
      .expect(409)
      .expect(hasCode("PHOTO_ORDER_OUTDATED"));
    await order([third, first, first]).expect(400);

    // Removing one leaves a gap, and the next goes after the last.
    await owner.delete(`/photos/${first}`).expect(204);
    const { photo } = await ask(Buffer.from("x"));

    expect((await photosOf()).map(({ id }) => id)).toEqual([
      third,
      second,
      photo.id,
    ]);
  });

  it("deletes the objects of a removed photo", async () => {
    const photo = await upload();
    const keys = PHOTO_FILES.map((file) =>
      variantKey(`photos/${photo.id}`, file),
    );

    await owner.delete(`/photos/${photo.id}`).expect(204);
    await owner.delete(`/photos/${photo.id}`).expect(404);
    await anyone().get(photoPath(photo.id, "480.webp")).expect(404);

    // The upload waits for its address to expire; the variants do not.
    const waiting = await prismaService.photoDeletion.findUniqueOrThrow({
      where: { key: uploadKey(photo.id) },
    });

    expect(waiting.availableAt.getTime()).toBeGreaterThan(Date.now());

    await app.get(PhotoProcessingService).sweep();
    await expect(
      Promise.all(keys.map((key) => exists(key))),
    ).resolves.not.toContain(true);

    await sweepLater();
    await expect(exists(uploadKey(photo.id))).resolves.toBe(false);
    await expect(prismaService.photoDeletion.count()).resolves.toBe(0);
  });

  it("lists the objects of a photo removed while it was being prepared", async () => {
    const file = await fixture("gps.jpg");
    const { photo, uploadUrl } = await ask(file);

    await put(uploadUrl, file);
    await prismaService.listingPhoto.update({
      where: { id: photo.id },
      data: { status: PhotoStatus.PROCESSING },
    });

    // Between the worker's last write and its word that the photo is ready.
    const write = photoStorage.write.bind(photoStorage);
    const spy = jest
      .spyOn(photoStorage, "write")
      .mockImplementation(async (key, body, contentType) => {
        await write(key, body, contentType);

        if (!key.endsWith("1600.webp")) return;

        await owner.delete(`/photos/${photo.id}`).expect(204);
        await prismaService.photoDeletion.deleteMany();
      });

    await app.get(PhotoProcessingService).process(photo.id);
    spy.mockRestore();
    await sweepLater();

    await expect(
      exists(variantKey(`photos/${photo.id}`, "1600.webp")),
    ).resolves.toBe(false);
  });

  it("sweeps an upload nobody finished, and queues one whose job was lost", async () => {
    const file = await fixture("gps.jpg");
    const abandoned = await ask(file);
    const lost = await ask(file);
    const recent = await ask(file);

    await put(abandoned.uploadUrl, file);
    await put(lost.uploadUrl, file);
    await prismaService.listingPhoto.update({
      where: { id: abandoned.photo.id },
      data: { createdAt: subHours(new Date(), 2) },
    });
    await prismaService.listingPhoto.update({
      where: { id: lost.photo.id },
      data: {
        status: PhotoStatus.PROCESSING,
        updatedAt: subMinutes(new Date(), 5),
      },
    });

    await app.get(PhotoProcessingService).sweep();

    expect((await photosOf()).map(({ id }) => id)).toEqual([
      lost.photo.id,
      recent.photo.id,
    ]);
    await expect(exists(uploadKey(abandoned.photo.id))).resolves.toBe(false);
    await expect(settled(lost.photo.id)).resolves.toMatchObject({
      status: PhotoStatus.READY,
    });
  });

  it("keeps the photos of a retired listing, which a stay still names", async () => {
    const photo = await upload();

    await owner.delete(`/listings/${listingId}`).expect(204);
    await anyone().get(photoPath(photo.id, "480.webp")).expect(200);
  });

  it("keeps the picture of the demo another seed will name", async () => {
    const id = randomUUID();

    await photoStorage.write(
      "photos/seed-e2e/480.webp",
      await fixture("gps.jpg"),
      "image/webp",
    );
    await prismaService.listingPhoto.create({
      data: {
        id,
        listingId,
        position: 0,
        status: PhotoStatus.READY,
        objectPrefix: "photos/seed-e2e",
        width: 3,
        height: 2,
        placeholder: "data:image/webp;base64,AA==",
      },
    });

    await anyone().get(photoPath(id, "480.webp")).expect(200);
    await owner.delete(`/photos/${id}`).expect(204);
    await sweepLater();
    await expect(exists("photos/seed-e2e/480.webp")).resolves.toBe(true);
  });

  it("answers a repeated word of an upload as the first", async () => {
    const photo = await upload();

    await owner.post(`/photos/${photo.id}/uploaded`).expect(204);
    await expect(photosOf()).resolves.toEqual([photo]);
  });

  it("refuses an address that names no variant", async () => {
    await anyone().get(`/photos/${randomUUID()}/961.avif`).expect(400);
    await anyone().get("/photos/nothing/480.avif").expect(400);
  });
});
