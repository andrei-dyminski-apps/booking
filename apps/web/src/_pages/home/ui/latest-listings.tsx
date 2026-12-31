import type { ReactNode } from "react";
import { ArrowRightIcon } from "lucide-react";
import {
  CatalogueCard,
  CatalogueCardSkeleton,
  coversOf,
  PHONE_COVER_SIZES,
} from "#entities/listing";
import { ROUTES, SITE_NAME } from "#shared/config";
import { ButtonLink } from "#shared/ui";
import { LATEST_COUNT, readLatestListings } from "../api/read-latest-listings";

/** The newest stays; with none to show, or none that can be read, there is no section. */
export const LatestListings = async () => {
  const latest = await readLatestListings();

  if (latest.length === 0) return null;

  const coverOf = coversOf(latest, COVER_SIZES);

  return (
    <LatestListingsSection>
      <ul role="list" className={GRID}>
        {latest.map((listing, index) => {
          const cover = coverOf(index);

          return (
            <li key={listing.id}>
              <CatalogueCard
                listing={listing}
                // Below the highlights, so none is the picture the screen opens on.
                cover={cover && { ...cover, priority: false }}
              />
            </li>
          );
        })}
      </ul>
    </LatestListingsSection>
  );
};

export const LatestListingsSkeleton = () => (
  <LatestListingsSection>
    <div className={GRID}>
      {Array.from({ length: LATEST_COUNT }, (_, index) => (
        <CatalogueCardSkeleton key={index} />
      ))}
    </div>
  </LatestListingsSection>
);

const LatestListingsSection = ({ children }: { children: ReactNode }) => (
  <section aria-labelledby="latest-heading" className="flex flex-col gap-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h2
        id="latest-heading"
        className="text-xl font-semibold tracking-tight sm:text-2xl"
      >
        New on {SITE_NAME}
      </h2>
      <ButtonLink href={ROUTES.catalogue} variant="outline">
        All stays
        <ArrowRightIcon />
      </ButtonLink>
    </div>

    {children}
  </section>
);

/** Two columns leave the third card on a row of its own, so it waits for the third column. */
const GRID =
  "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:max-lg:*:nth-3:hidden";

/** The width of a card of that grid: the window less the shell's sidebar, padding and gaps. */
const COVER_SIZES = `(min-width: 80rem) calc((100vw - 21rem) / 3), (min-width: 64rem) calc((100vw - 5rem) / 3), (min-width: 40rem) calc((100vw - 4rem) / 2), ${PHONE_COVER_SIZES}`;
