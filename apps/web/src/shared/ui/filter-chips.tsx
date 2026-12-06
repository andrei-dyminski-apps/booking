"use client";

import Link from "next/link";
import { XIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { Badge } from "@repo/ui/components/badge";
import { ButtonLink } from "./button-link";

/** One filter that is on, and the address that is this same search without it. */
export type FilterChip = {
  key: string;
  label: string;
  value: string;
  href: string;
};

function updateScrollEdges(row: HTMLDivElement) {
  const remaining = row.scrollWidth - row.clientWidth - row.scrollLeft;
  row.toggleAttribute("data-overflow-left", row.scrollLeft > 1);
  row.toggleAttribute("data-overflow-right", remaining > 1);
}

/**
 * What a list is currently being filtered by, and the way to take each of it off again.
 *
 * Every chip is a link to the same search without that filter, which is the whole trick:
 * the filters live in the address bar, so removing one is another address rather than a
 * piece of state somebody has to keep in step with the boxes. It needs no JavaScript, it
 * survives a reload, and the browser's Back button undoes it.
 *
 * Which filters those are, and what each of them is called, belongs to the screen that
 * knows what is being filtered — this draws them.
 */
export const FilterChips = ({
  filters,
  clearHref,
}: {
  filters: FilterChip[];
  /**
   * The same search with nothing filtered, and the ordering left where the visitor put it;
   * `null` when that is the page already, and "Clear all" would go nowhere.
   */
  clearHref: string | null;
}) => {
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (row === null) return;

    updateScrollEdges(row);
    const observer = new ResizeObserver(() => updateScrollEdges(row));
    observer.observe(row);
    for (const chip of row.children) observer.observe(chip);
    return () => observer.disconnect();
  }, [filters]);

  if (filters.length === 0) return null;

  return (
    <div className="flex min-w-0 grow basis-full items-start gap-6 lg:basis-[max-content]">
      <div className="relative -m-1 min-w-0 before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:z-10 before:hidden before:w-5 before:bg-linear-to-r before:from-background before:to-transparent after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:z-10 after:hidden after:w-5 after:bg-linear-to-l after:from-background after:to-transparent has-data-overflow-left:before:block has-data-overflow-right:after:block">
        {/* Position the screen reader text inside the scroller. */}
        <div
          ref={rowRef}
          className="relative flex min-w-0 scroll-px-5 scrollbar-none items-center gap-2 overflow-x-auto overscroll-x-contain p-1 not-any-pointer-coarse:flex-wrap not-any-pointer-coarse:overflow-visible"
          onScroll={(event) => updateScrollEdges(event.currentTarget)}
        >
          {filters.map((filter) => (
            <Badge
              key={filter.key}
              variant="secondary"
              className="h-7 max-w-full shrink-0 gap-1 pr-1 pl-2.5"
              render={<Link href={filter.href} />}
            >
              <span className="truncate">
                {filter.label}: {filter.value}
              </span>
              <span
                aria-hidden
                className="grid size-4 shrink-0 place-items-center rounded-full bg-foreground/10"
              >
                <XIcon className="size-2.5" />
              </span>
              <span className="sr-only">— remove this filter</span>
            </Badge>
          ))}
        </div>
      </div>

      {clearHref !== null && (
        <ButtonLink
          href={clearHref}
          variant="ghost"
          size="sm"
          className="-mx-2.5 h-7 shrink-0"
        >
          Clear all
        </ButtonLink>
      )}
    </div>
  );
};
