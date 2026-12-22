import { redirect } from "next/navigation";
import { preconnect } from "react-dom";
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
  RefusedSearchNotice,
  StalePageNotice,
} from "#shared/ui";
import { googleMaps, googleMapsSigningSecret } from "#shared/config";
import { readCataloguePage } from "../api/read-catalogue-page";
import { catalogueJsonLd } from "../lib/catalogue-json-ld";
import {
  activeFilters,
  boundsOfParam,
  catalogueHref,
  readCatalogueSearch,
} from "../lib/catalogue-search";
import { initialCamera } from "../lib/map-camera";
import { staticMapUrls } from "../lib/static-map-url";
import { CatalogueResults } from "./catalogue-results";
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
  // Google's script, the map's configuration and its tiles all come from this host, and a
  // wide screen asks for them as soon as the page hydrates.
  if (maps !== null) preconnect("https://maps.googleapis.com");
  const area = boundsOfParam(values.bounds);
  // Where the map opens, worked out here so the static picture and the live map that
  // replaces it stand at the same place — the live map is never created at the world.
  const camera = maps === null ? null : initialCamera(area, page?.items ?? []);
  const secret = googleMapsSigningSecret();
  const staticMap =
    maps === null || camera === null || secret === null
      ? null
      : staticMapUrls({ apiKey: maps.apiKey, secret, camera });

  const empty = (
    <>
      {staleCursor && <StalePageNotice firstPageHref={catalogueHref(values)} />}
      {page !== null &&
        page.items.length === 0 &&
        (filtered ? (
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
        ))}
      {query === null && <RefusedSearchNotice />}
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
    <div className="flex flex-col gap-4">
      {page !== null && (
        <JsonLd data={catalogueJsonLd(page.items, catalogueHref(values))} />
      )}

      <PageHeading
        title="Stays"
        description="Every listing on offer. The filters live in the address bar, so a search is a link you can send."
      />

      <CatalogueResults
        maps={maps}
        values={values}
        area={area}
        camera={camera}
        staticMap={staticMap}
        searchHref={catalogueHref(values, query?.cursor)}
        query={query}
        firstPage={page}
        toolbar={toolbar}
        empty={empty}
      />
    </div>
  );
};
