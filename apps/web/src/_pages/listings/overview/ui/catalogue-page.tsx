import { redirect } from "next/navigation";
import { WarehouseIcon } from "lucide-react";
import { earliestToday } from "@repo/contracts";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@repo/ui/components/empty";
import {
  JsonLd,
  NoMatchesNotice,
  PageHeading,
  Pager,
  RefusedSearchNotice,
  StalePageNotice,
} from "#shared/ui";
import { googleMaps } from "#shared/config";
import { readCataloguePage } from "../api/read-catalogue-page";
import { catalogueJsonLd } from "../lib/catalogue-json-ld";
import { toMapListing } from "../lib/map-listing";
import {
  activeFilters,
  boundsOfParam,
  catalogueHref,
  readCatalogueSearch,
} from "../lib/catalogue-search";
import { CatalogueCard } from "./catalogue-card";
import { CatalogueItem } from "./catalogue-highlight";
import { CatalogueLayout } from "./catalogue-layout";
import { CatalogueToolbar } from "./catalogue-toolbar";

export const CataloguePage = async ({
  searchParams,
}: PageProps<"/listings">) => {
  const { query, errors, values, canonical } = readCatalogueSearch(
    await searchParams,
  );

  // One search, one address. The dialog is a `GET` form, so it submits every box it has
  // and lands on `?from=&to=&minPrice=100&…` — the same search the chips write as
  // `?minPrice=100`. Redirecting before anything is read makes the second of those the
  // only address the catalogue is ever served at, and it does the same for a link
  // somebody wrote by hand. It happens before the API is asked, so the round trip costs
  // a redirect and not a fetch; a refused search is redirected too, because the boxes
  // showing the mistake belong at the address it is going to be corrected at.
  //
  // Temporary rather than permanent on purpose: a 308 is cached by the browser for good,
  // and which addresses this one collapses is a decision of this slice rather than a
  // property of the URL.
  if (canonical !== null) redirect(canonical);

  // A question the contract refuses is not put to the API at all: the messages are under
  // the boxes, and an unfiltered list beside them would read as the answer to it.
  const page = query === null ? null : await readCataloguePage(query);
  const staleCursor = query !== null && page === null;
  // One read of what is on: the toolbar draws the same list as chips and counts it on the
  // button that opens the dialog, and the empty state asks whether there was a filter to
  // blame for it.
  const filters = activeFilters(values);
  const filtered = filters.length > 0;
  // With a key the list stands beside a map; without one it is the list it always was.
  const maps = googleMaps();

  const results = (
    <>
      {staleCursor && <StalePageNotice firstPageHref={catalogueHref(values)} />}

      {page !== null &&
        (page.items.length === 0 ? (
          // An empty answer has two reasons and they read differently: a search nothing
          // matched is a filter away from an answer, and a catalogue with nothing in it is
          // not.
          filtered ? (
            <NoMatchesNotice />
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <WarehouseIcon />
                </EmptyMedia>
                <EmptyTitle>Nothing on offer yet</EmptyTitle>
                <EmptyDescription>
                  No listing has been published. The first one an owner puts up
                  will be here.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        ) : (
          <ul
            role="list"
            className={
              maps === null
                ? "grid gap-4 sm:grid-cols-2"
                : "grid gap-4 sm:grid-cols-2 lg:grid-cols-1"
            }
          >
            {page.items.map((listing) =>
              maps === null ? (
                <li key={listing.id}>
                  <CatalogueCard listing={listing} />
                </li>
              ) : (
                <CatalogueItem key={listing.id} id={listing.id}>
                  <CatalogueCard listing={listing} />
                </CatalogueItem>
              ),
            )}
          </ul>
        ))}

      {query === null && <RefusedSearchNotice />}

      {page !== null && (
        <Pager
          nextHref={
            page.nextCursor !== null
              ? catalogueHref(values, page.nextCursor)
              : null
          }
          firstHref={query?.cursor !== undefined ? catalogueHref(values) : null}
        />
      )}
    </>
  );
  const toolbar = (
    <CatalogueToolbar
      values={values}
      errors={errors}
      filters={filters}
      earliest={earliestToday()}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      {page !== null && (
        <JsonLd data={catalogueJsonLd(page.items, catalogueHref(values))} />
      )}

      <PageHeading
        title="Stays"
        description="Every listing on offer. The filters live in the address bar, so a search is a link you can send."
      />

      {maps === null ? (
        <>
          {toolbar}
          {results}
        </>
      ) : (
        <CatalogueLayout
          maps={maps}
          values={values}
          area={boundsOfParam(values.bounds)}
          searchHref={catalogueHref(values, query?.cursor)}
          listings={page?.items.map(toMapListing) ?? []}
          toolbar={toolbar}
        >
          {results}
        </CatalogueLayout>
      )}
    </div>
  );
};
