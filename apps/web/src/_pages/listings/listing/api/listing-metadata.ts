import type { Metadata } from "next";
import { ROUTES, SITE_NAME } from "#shared/config";
import { descriptionSummary } from "../lib/description-summary";
import { findStay } from "./read-listing";

/**
 * The listing's title, description and shared link, all three off the row the page
 * renders — the same answer (`findStay`). A missing or retired listing is drawn by the page under
 * a 200, so `noindex` is what keeps it out of a search engine.
 */
export const generateListingMetadata = async ({
  params,
}: PageProps<"/listings/[id]">): Promise<Metadata> => {
  const found = await findStay((await params).id);

  if (found === null) {
    return { title: "Not found", robots: { index: false, follow: true } };
  }

  const { listing } = found;
  const description = descriptionSummary(listing.description);
  const path = ROUTES.listing(listing.id);

  return {
    title: listing.title,
    description,
    alternates: { canonical: path },
    // A page's `openGraph` replaces the layout's whole rather than merging into it.
    openGraph: {
      siteName: SITE_NAME,
      type: "website",
      title: listing.title,
      description,
      url: path,
    },
  };
};
