import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PHOTO_FILES, PhotoFailure } from "@repo/contracts";
import sharp from "sharp";
import { UnusablePhotoError } from "../domain/photo.errors";
import { preparePhoto } from "./prepare-photo";

const fixture = (name: string): Promise<Buffer> =>
  readFile(join(__dirname, "../fixtures", name));

/** Why the file was refused. */
async function failureOf(file: Buffer): Promise<PhotoFailure> {
  try {
    await preparePhoto(file);
  } catch (error) {
    if (error instanceof UnusablePhotoError) return error.failure;

    throw error;
  }

  throw new Error("The file was accepted");
}

/** The colour at a point given in shares of the picture's sides. */
async function colourAt(
  picture: Buffer,
  x: number,
  y: number,
): Promise<number[]> {
  const { width, height } = await sharp(picture).metadata();

  return [
    ...(await sharp(picture)
      .extract({
        left: Math.round(width * x),
        top: Math.round(height * y),
        width: 1,
        height: 1,
      })
      .removeAlpha()
      .raw()
      .toBuffer()),
  ];
}

describe("preparePhoto", () => {
  it("makes every width in both formats, none wider than the photo was", async () => {
    const { width, height, placeholder, variants } = await preparePhoto(
      await fixture("gps.jpg"),
    );

    expect({ width, height }).toEqual({ width: 1200, height: 800 });
    expect(placeholder).toMatch(/^data:image\/webp;base64,/);
    expect(placeholder.length).toBeLessThan(500);
    expect(variants.map(({ file }) => file)).toEqual(PHOTO_FILES);

    for (const { file, body, contentType } of variants) {
      const [name, format] = file.split(".");
      const metadata = await sharp(body).metadata();

      expect(contentType).toBe(`image/${String(format)}`);
      expect(metadata.format).toBe(format === "avif" ? "heif" : "webp");
      expect(metadata.width).toBe(Math.min(Number(name), 1200));
    }
  });

  it("leaves the coordinates a phone wrote in none of them", async () => {
    const original = await fixture("gps.jpg");

    // The fixture has them, or the rest of this proves nothing.
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const { variants } = await preparePhoto(original);

    for (const { body } of variants) {
      const { exif, xmp, iptc } = await sharp(body).metadata();

      expect({ exif, xmp, iptc }).toEqual({});
      expect(body.includes("StayDesk")).toBe(false);
    }
  });

  it("stands a photo taken sideways upright", async () => {
    const original = await fixture("sideways.jpg");

    expect(await sharp(original).metadata()).toMatchObject({
      width: 800,
      height: 600,
      orientation: 6,
    });

    const { width, height, variants } = await preparePhoto(original);

    expect({ width, height }).toEqual({ width: 600, height: 800 });

    for (const { body } of variants) {
      const [wallRed = 0, , wallBlue = 0] = await colourAt(body, 0.05, 0.05);
      const [floorRed = 0, , floorBlue = 0] = await colourAt(body, 0.05, 0.95);

      expect(wallBlue).toBeGreaterThan(wallRed);
      expect(floorRed).toBeGreaterThan(floorBlue);
    }
  });

  it("puts white behind what is transparent", async () => {
    const { variants, placeholder } = await preparePhoto(
      await sharp({
        create: {
          width: 600,
          height: 400,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .png()
        .toBuffer(),
    );
    const pictures = [
      ...variants.map(({ body }) => body),
      Buffer.from(placeholder.split(",")[1] ?? "", "base64"),
    ];

    for (const picture of pictures) {
      expect((await sharp(picture).metadata()).hasAlpha).toBe(false);

      for (const channel of await colourAt(picture, 0.5, 0.5)) {
        expect(channel).toBeGreaterThan(250);
      }
    }
  });

  it("refuses text named like a photo", async () => {
    await expect(failureOf(await fixture("text.jpg"))).resolves.toBe(
      PhotoFailure.NOT_A_PICTURE,
    );
  });

  it("refuses a picture of a format nobody may upload", async () => {
    const gif = await sharp(await fixture("gps.jpg"))
      .resize(20)
      .gif()
      .toBuffer();

    await expect(failureOf(gif)).resolves.toBe(PhotoFailure.NOT_A_PICTURE);
  });

  it("refuses a photo whose file was cut short", async () => {
    const whole = await fixture("gps.jpg");

    await expect(
      failureOf(whole.subarray(0, Math.round(whole.length / 2))),
    ).resolves.toBe(PhotoFailure.NOT_A_PICTURE);
  });

  it("refuses a small file that unpacks into too many pixels", async () => {
    await expect(failureOf(await fixture("too-many-pixels.png"))).resolves.toBe(
      PhotoFailure.TOO_MANY_PIXELS,
    );
  });

  it("refuses an interlaced picture whose 16 bits a channel unpack into twice the memory", async () => {
    // 13.5 megapixels, well under the limit.
    const picture = (progressive: boolean): Promise<Buffer> =>
      sharp({
        create: { width: 4_500, height: 3_000, channels: 4, background: "red" },
      })
        .toColourspace("rgb16")
        .png({ progressive })
        .toBuffer();

    await expect(failureOf(await picture(true))).resolves.toBe(
      PhotoFailure.TOO_MANY_PIXELS,
    );
    // Not interlaced, it is decoded row by row, and its depth costs nothing.
    await expect(preparePhoto(await picture(false))).resolves.toMatchObject({
      width: 4_500,
      height: 3_000,
    });
  }, 30_000);

  it.each([
    // Both encoders refuse a side past 16,383 pixels.
    { width: 1_000, height: 20_000, served: { width: 200, height: 4_000 } },
    // Neither refuses this one, which takes them half a gigabyte.
    { width: 1_500, height: 16_000, served: { width: 375, height: 4_000 } },
    { width: 10, height: 12_000, served: { width: 3, height: 4_000 } },
  ])(
    "shrinks a strip of $width by $height to a height it can be served at",
    async ({ width, height, served }) => {
      const strip = await sharp({
        create: { width, height, channels: 3, background: "red" },
      })
        .jpeg()
        .toBuffer();
      const photo = await preparePhoto(strip);

      // The size is the variants' own, or a page would promise a sharper picture.
      expect({ width: photo.width, height: photo.height }).toEqual(served);
      expect(photo.placeholder.length).toBeLessThan(500);

      for (const { body } of photo.variants) {
        expect(await sharp(body).metadata()).toMatchObject(served);
      }
    },
  );

  it("states the size of a photo as tall as a phone's screen as it was", async () => {
    const portrait = await sharp({
      create: { width: 1_290, height: 2_796, channels: 3, background: "red" },
    })
      .jpeg()
      .toBuffer();

    await expect(preparePhoto(portrait)).resolves.toMatchObject({
      width: 1_290,
      height: 2_796,
    });
  });

  it.each([
    // The widest variant is served whole, so the photo keeps the size it came in.
    { width: 4_000, height: 3_000, stated: 4_000, widest: 2_880 },
    // Upright it would hold twice the pixels: narrower, and stated as narrow as it is.
    { width: 3_000, height: 4_500, stated: 2_065, widest: 2_065 },
  ])(
    "keeps the largest variant of $width by $height within its pixels",
    async ({ width, height, stated, widest }) => {
      const photo = await preparePhoto(
        await sharp({
          create: { width, height, channels: 3, background: "red" },
        })
          .jpeg()
          .toBuffer(),
      );
      const largest = photo.variants.at(-1);

      expect(photo.width).toBe(stated);
      expect((await sharp(largest?.body).metadata()).width).toBe(widest);
    },
  );
});
