import {
  MAX_PHOTO_PIXELS,
  PHOTO_FORMATS,
  PHOTO_WIDTHS,
  PhotoFailure,
  type PhotoFile,
  type PhotoFormat,
  type ReadyPhoto,
} from "@repo/contracts";
import sharp, { type Metadata, type Sharp } from "sharp";
import { UnusablePhotoError } from "../domain/photo.errors";

/**
 * A photo is prepared inside the API's own process, whose instance is small, so libvips is
 * kept to what one photo takes: one thread to an image, and nothing cached between photos
 * that have nothing in common. The figures are in `docs/development.md`.
 */
sharp.concurrency(1);
sharp.cache(false);

/** Read from the bytes: neither the name nor the type a browser claimed is believed. */
const READABLE = new Set(["jpeg", "png", "webp"]);

const PLACEHOLDER_WIDTH = 16;

const LARGEST_WIDTH = Math.max(...PHOTO_WIDTHS);

/**
 * How tall the largest variant may be: past any phone's screen, and far from the 16,383
 * pixels neither encoder goes beyond. What it bounds is memory — encoding takes as much as
 * the variant is large, and a strip 1,600 wide could otherwise be 31,000 tall.
 */
const LARGEST_HEIGHT = 4_000;

/**
 * The most pixels the largest variant may hold, for the same memory: a landscape photo of
 * 4:3 fits at the full width, and one standing upright is made narrower instead.
 */
const LARGEST_PIXELS = 6_400_000;

/** A strip's placeholder is no taller than this, or it would not be a few bytes. */
const PLACEHOLDER_HEIGHT = 64;

/**
 * The most an interlaced picture may unpack into: `MAX_PHOTO_PIXELS` of four channels, a
 * byte each. Any other is decoded a few rows at a time, but an interlaced one is held whole,
 * and 16 bits to a channel make it twice the size its pixels say.
 */
const MAX_INTERLACED_BYTES = MAX_PHOTO_PIXELS * 4;

const ENCODE: Record<PhotoFormat, (image: Sharp) => Sharp> = {
  avif: (image) => image.avif({ quality: 55, effort: 3 }),
  webp: (image) => image.webp({ quality: 78 }),
};

export type PreparedPhoto = Pick<
  ReadyPhoto,
  "width" | "height" | "placeholder"
> & {
  variants: { file: PhotoFile; contentType: string; body: Buffer }[];
};

/**
 * What visitors are served, made of what a host sent. The original is decoded once, turned
 * the way its EXIF says and shrunk to the largest width; the rest are made of that, so a
 * photo of twenty-five megapixels is held in memory whole at most once. One past
 * `LARGEST_HEIGHT` or `LARGEST_PIXELS` is shrunk to that instead, and is from then on as
 * wide as that left it: the size answered is what a page states in its `srcset`.
 *
 * Nothing of the original's metadata is carried over — sharp keeps none unless asked — and
 * that is the point of re-encoding even a photo already small enough: a phone writes the
 * coordinates of the room into it, and a listing shows its place only roughly.
 *
 * What is transparent in it becomes white: a page draws the placeholder behind a photo, and
 * it would go on showing through one that has loaded.
 *
 * Throws `UnusablePhotoError` for a file no further try could make a picture of.
 */
export async function preparePhoto(original: Buffer): Promise<PreparedPhoto> {
  const size = await readSize(original);
  const largest = await decode(original, size);
  const { width, height } =
    largest.info.width < Math.min(size.width, LARGEST_WIDTH)
      ? largest.info
      : size;
  const variants: PreparedPhoto["variants"] = [];

  // One after another: side by side they would each hold an encoder's memory at once.
  for (const variantWidth of PHOTO_WIDTHS) {
    for (const format of PHOTO_FORMATS) {
      variants.push({
        file: `${variantWidth}.${format}`,
        contentType: `image/${format}`,
        body: await ENCODE[format](
          fromPixels(largest).resize({
            width: variantWidth,
            withoutEnlargement: true,
          }),
        ).toBuffer(),
      });
    }
  }

  const placeholder = await fromPixels(largest)
    .resize({
      width: PLACEHOLDER_WIDTH,
      height: PLACEHOLDER_HEIGHT,
      fit: "inside",
    })
    .webp({ quality: 40 })
    .toBuffer();

  return {
    width,
    height,
    placeholder: `data:image/webp;base64,${placeholder.toString("base64")}`,
    variants,
  };
}

/** The photo's size as it is looked at: a sideways one has its sides swapped. */
async function readSize(
  original: Buffer,
): Promise<{ width: number; height: number }> {
  let metadata: Metadata;

  try {
    // Reads the header alone. The limit is lifted here so that a picture above it can be
    // told apart from a file that is none.
    metadata = await sharp(original, { limitInputPixels: false }).metadata();
  } catch (cause) {
    throw new UnusablePhotoError(PhotoFailure.NOT_A_PICTURE, { cause });
  }

  if (!READABLE.has(metadata.format)) {
    throw new UnusablePhotoError(PhotoFailure.NOT_A_PICTURE);
  }

  const pixels = metadata.width * metadata.height;
  const bytesPerChannel = metadata.depth === "ushort" ? 2 : 1;

  if (
    pixels > MAX_PHOTO_PIXELS ||
    (metadata.isProgressive &&
      pixels * metadata.channels * bytesPerChannel > MAX_INTERLACED_BYTES)
  ) {
    throw new UnusablePhotoError(PhotoFailure.TOO_MANY_PIXELS);
  }

  return metadata.autoOrient;
}

type Pixels = { data: Buffer; info: sharp.OutputInfo };

async function decode(
  original: Buffer,
  { width, height }: { width: number; height: number },
): Promise<Pixels> {
  try {
    return await sharp(original, {
      limitInputPixels: MAX_PHOTO_PIXELS,
      // A photo whose upload was cut short is refused rather than shown half grey, and one
      // with a byte out of place is not.
      failOn: "truncated",
      autoOrient: true,
    })
      .resize({
        width: Math.max(
          1,
          Math.min(
            LARGEST_WIDTH,
            Math.floor(Math.sqrt((LARGEST_PIXELS * width) / height)),
          ),
        ),
        height: LARGEST_HEIGHT,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "white" })
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch (cause) {
    throw new UnusablePhotoError(PhotoFailure.NOT_A_PICTURE, { cause });
  }
}

function fromPixels({ data, info }: Pixels): Sharp {
  const { width, height, channels } = info;

  return sharp(data, { raw: { width, height, channels } });
}
