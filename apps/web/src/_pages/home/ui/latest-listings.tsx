import type { ReactNode } from "react";
import { ArrowRightIcon } from "lucide-react";
import { Skeleton } from "@repo/ui/components/skeleton";
import { CatalogueCard } from "#entities/listing";
import { ROUTES, SITE_NAME } from "#shared/config";
import { ButtonLink } from "#shared/ui";
import { LATEST_COUNT, readLatestListings } from "../api/read-latest-listings";

/** The newest stays; with none to show, or none that can be read, there is no section. */
export const LatestListings = async () => {
  const latest = await readLatestListings();

  if (latest.length === 0) return null;

  return (
    <LatestListingsSection>
      <ul role="list" className={GRID}>
        {latest.map((listing) => (
          <li key={listing.id}>
            <CatalogueCard listing={listing} />
          </li>
        ))}
      </ul>
    </LatestListingsSection>
  );
};

export const LatestListingsSkeleton = () => (
  <LatestListingsSection>
    <div className={GRID}>
      {Array.from({ length: LATEST_COUNT }, (_, index) => (
        <Skeleton key={index} className="h-50 w-full rounded-xl" />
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

const GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";
