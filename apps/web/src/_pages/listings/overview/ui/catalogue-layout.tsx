"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ListIcon, MapIcon } from "lucide-react";
import { Button } from "@repo/ui/components/button";
import { Skeleton } from "@repo/ui/components/skeleton";
import { cn } from "@repo/ui/lib/utils";
import type { MapBounds } from "@repo/contracts";
import type { GoogleMaps } from "#shared/config";
import { SearchNavigation } from "#shared/ui";
import type { FilterValues } from "../lib/catalogue-search";
import type { MapListing } from "../lib/map-listing";
import type { CatalogueNavigation } from "../lib/use-catalogue-camera";
import { CatalogueHighlight } from "./catalogue-highlight";

// The map library and Google's script load only once a map is on the screen: on a phone
// that is when "Map" is pressed, so a visitor who only reads the list spends no map load
// of the quota and downloads none of it.
const CatalogueMap = dynamic(
  () => import("./catalogue-map").then((module) => module.CatalogueMap),
  { ssr: false, loading: () => <Skeleton className="size-full" /> },
);

/** Tailwind's `lg`, where the list and the map stand side by side. */
const WIDE = "(min-width: 64rem)";

function subscribeToWidth(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);

  return () => {
    query.removeEventListener("change", onChange);
  };
}

/**
 * The catalogue with a map: the list and the map side by side on a wide screen, and on a
 * phone one of the two at a time behind a button that swaps them. Only drawn with a maps
 * key — without one the page is the list it always was.
 *
 * The list stays the server's: it arrives as `children`, and what this adds around it is
 * the listing both halves point at (`CatalogueHighlight`) and which half a phone shows.
 * Once drawn, the map stays mounted when a phone goes back to the list, so swapping again
 * costs no second map load.
 */
export const CatalogueLayout = ({
  maps,
  values,
  area,
  searchHref,
  listings,
  toolbar,
  children,
}: {
  maps: GoogleMaps;
  values: FilterValues;
  /** The area the address names, parsed by the server; `null` when it names none. */
  area: MapBounds | null;
  searchHref: string;
  listings: MapListing[];
  toolbar: ReactNode;
  children: ReactNode;
}) => {
  const router = useRouter();
  const [searchPending, startSearch] = useTransition();
  const navigation = useRef<CatalogueNavigation>({
    generation: 0,
    pending: false,
  });
  const [hovered, hover] = useState<string | null>(null);
  const [focused, focus] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const wide = useSyncExternalStore(
    subscribeToWidth,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
  const [drawn, setDrawn] = useState(false);
  const visible = wide || view === "map";
  const highlight = useMemo(
    () => ({ highlighted: [hovered, focused], hover, focus }),
    [hovered, focused],
  );

  if (!drawn && visible) setDrawn(true);

  useLayoutEffect(() => {
    navigation.current.pending = searchPending;
  }, [searchPending]);

  const navigate = useCallback(
    (href: string) => {
      // Close the gap before React can commit the pending state.
      navigation.current.generation += 1;
      navigation.current.pending = true;
      startSearch(() => router.push(href));
    },
    [router, startSearch],
  );

  const followLink = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.target instanceof Element)
    )
      return;

    const link = event.target.closest("a[href]");
    if (
      !(link instanceof HTMLAnchorElement) ||
      link.origin !== window.location.origin ||
      (link.target !== "" && link.target !== "_self") ||
      link.hasAttribute("download")
    )
      return;

    // Links in the catalogue share the filter transition so the map stays inert until
    // navigation commits. The links' own click handlers still run.
    event.preventDefault();
    navigate(link.pathname + link.search + link.hash);
  };

  return (
    <SearchNavigation value={navigate}>
      <CatalogueHighlight value={highlight}>
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
          <div
            onClickCapture={followLink}
            className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6"
          >
            {toolbar}
            <div
              className={cn(
                // Room under the list for the phone's floating "Map" button.
                "flex min-w-0 flex-col gap-6 max-lg:pb-16",
                view === "map" && "max-lg:hidden",
              )}
            >
              {children}
            </div>
          </div>

          <section
            aria-label="Map of the stays"
            inert={searchPending}
            className={cn(
              "h-[70dvh] overflow-hidden rounded-xl border lg:sticky lg:top-[calc(var(--app-header-height)+1rem)] lg:h-[calc(100dvh-var(--app-header-height)-2rem)]",
              view === "list" && "max-lg:hidden",
            )}
          >
            {drawn ? (
              <CatalogueMap
                maps={maps}
                values={values}
                area={area}
                searchHref={searchHref}
                listings={listings}
                visible={visible}
                navigation={navigation}
                highlighted={highlight.highlighted}
                onHover={hover}
                onFocus={focus}
              />
            ) : (
              // A wide screen draws the map only once it has hydrated and knows it is wide.
              <Skeleton className="size-full" />
            )}
          </section>
        </div>

        <Button
          className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full shadow-lg lg:hidden"
          onClick={() => setView(view === "list" ? "map" : "list")}
        >
          {view === "list" ? <MapIcon /> : <ListIcon />}
          {view === "list" ? "Map" : "List"}
        </Button>
      </CatalogueHighlight>
    </SearchNavigation>
  );
};
