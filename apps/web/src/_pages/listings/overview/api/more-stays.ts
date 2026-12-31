import {
  listingPageSchema,
  type ListingPage,
  type ListingQuery,
} from "@repo/contracts";
import { listingsApi } from "#shared/api";

/**
 * What the pages after the first need of the contract's schemas, in a module the browser
 * loads when it has such a page to read (`useCataloguePages`). The transport and the
 * schemas bring zod, and a visitor who only opens the catalogue parses nothing.
 */

/**
 * What "Show more stays" adds after `query.cursor`. Pages of this visitor still held from
 * the browser's history follow the same cursor, so they are the answer when there are any:
 * a page asked for instead would take their place in the history entry.
 */
export async function readMoreStays(
  query: ListingQuery,
  signal: AbortSignal,
  held?: unknown,
): Promise<ListingPage> {
  return (
    parseSavedStays(held) ??
    (await listingsApi.page(query, { cache: "no-store" }, signal))
  );
}

/**
 * The pages an entry of the browser's history holds, or `undefined` for what this build
 * cannot read: the entry may have been written by an earlier one.
 */
export function parseSavedStays(extra: unknown): ListingPage | undefined {
  return listingPageSchema.safeParse(extra).data;
}
