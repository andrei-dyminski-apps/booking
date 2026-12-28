import { headers } from "next/headers";
import type { PhotoWidth } from "@repo/contracts";
import { photoResponse } from "#shared/api";
import { SITE_DESCRIPTION, SITE_NAME, siteUrl } from "#shared/config";
import { orNotFound, requireId } from "#shared/lib";
import { photoAlt } from "../lib/photo-alt";
import { readListing } from "./read-listing";

/** The id of the site's own card, where a listing has no photo to share. */
const BRAND = "brand";

/** Not the widest there is: a messenger draws a small card and may refuse a heavy file. */
const SHARED_WIDTH: PhotoWidth = 1600;

/**
 * The picture a shared link of the listing shows — its cover, whole — through the file
 * convention of the listing's own route: the brand card of `app/` is one too, and it
 * outranks whatever a page's `openGraph` names. The photo's id is part of the address, so
 * a listing with a new cover is shared under a new one and no messenger shows the old.
 */
export async function generateListingImages({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { title, photos } = await orNotFound(
    readListing(requireId((await params).id)),
  );
  const [cover] = photos;

  if (cover === undefined) {
    return [
      {
        id: BRAND,
        alt: `${SITE_NAME}: ${SITE_DESCRIPTION}`,
        size: { width: 1200, height: 630 },
        contentType: "image/png",
      },
    ];
  }

  const width = Math.min(cover.width, SHARED_WIDTH);

  return [
    {
      id: cover.id,
      alt: photoAlt(0, photos.length, title),
      size: {
        width,
        height: Math.round((cover.height * width) / cover.width),
      },
      contentType: "image/webp",
    },
  ];
}

export async function ListingImage({
  id,
}: {
  id: Promise<string | number>;
}): Promise<Response> {
  const photoId = String(await id);

  return photoId === BRAND
    ? Response.redirect(siteUrl("/opengraph-image.png"))
    : photoResponse(
        photoId,
        `${SHARED_WIDTH}.webp`,
        (await headers()).get("x-forwarded-for"),
      );
}
