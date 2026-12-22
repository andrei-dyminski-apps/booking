"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useListHistory } from "../lib/pagination/use-list-history";
import { ButtonLink } from "./button-link";

export const Pager = ({
  nextHref,
  previousHref,
  firstHref,
}: {
  nextHref: string | null;
  previousHref?: string | null;
  firstHref: string | null;
}) => {
  const path = usePathname();
  const search = useSearchParams();
  useListHistory(`${path}?${search.toString()}`);

  if (!nextHref && !previousHref && !firstHref) return null;

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-center gap-2"
    >
      {previousHref && (
        <ButtonLink href={previousHref} rel="prev" variant="outline">
          Previous page
        </ButtonLink>
      )}
      {nextHref && (
        <ButtonLink href={nextHref} rel="next" variant="outline">
          Next page
        </ButtonLink>
      )}
      {firstHref && (
        <ButtonLink href={firstHref} variant="ghost">
          Back to the first page
        </ButtonLink>
      )}
    </nav>
  );
};
