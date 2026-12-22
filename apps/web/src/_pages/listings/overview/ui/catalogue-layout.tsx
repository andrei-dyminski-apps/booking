"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useMediaQuery } from "@repo/ui/hooks/use-media-query";
import { ListIcon, MapIcon } from "lucide-react";
import { Button } from "@repo/ui/components/button";
import { Skeleton } from "@repo/ui/components/skeleton";
import { cn } from "@repo/ui/lib/utils";
import type { MapBounds } from "@repo/contracts";
import type { GoogleMaps } from "#shared/config";
import { SearchNavigation } from "#shared/ui";
import type { FilterValues } from "../lib/catalogue-search";
import type { MapCamera } from "../lib/map-camera";
import type { MapListing } from "../lib/map-listing";
import { preloadGoogleMaps } from "../lib/preload-google-maps";
import type { StaticMap } from "../lib/static-map-url";
import type { CatalogueNavigation } from "../lib/use-catalogue-camera";
import { CatalogueHighlight } from "./catalogue-highlight";
import { STATIC_MAP_MEDIA, StaticCatalogueMap } from "./static-catalogue-map";

// The map library and Google's script load only once a live map is wanted: on a phone
// that is when "Map" is pressed, and on a wide screen standing on a static picture when
// the visitor first reaches for the map. A visitor who only reads the list spends no
// dynamic map load of the quota and downloads none of it.
const CatalogueMap = dynamic(
  () => import("./catalogue-map").then((module) => module.CatalogueMap),
  { ssr: false, loading: () => <Skeleton className="size-full" /> },
);

/** Tailwind's `lg`, where the list and the map stand side by side. */
const WIDE = "(min-width: 64rem)";

type View = "list" | "map";

const CatalogueView = createContext<{
  view: View;
  setView: (view: View) => void;
} | null>(null);

export const CatalogueViewToggle = () => {
  const catalogueView = use(CatalogueView);
  if (catalogueView === null) return null;

  const { view, setView } = catalogueView;
  const showMap = view === "list";

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="ms-auto lg:hidden"
      onClick={() => setView(showMap ? "map" : "list")}
    >
      {showMap ? <MapIcon /> : <ListIcon />}
      {showMap ? "Map" : "List"}
    </Button>
  );
};

/**
 * The catalogue with a map: the list and the map side by side on a wide screen, and on a
 * phone one of the two at a time behind a button that swaps them. Only drawn with a maps
 * key — without one the page is the list it always was.
 *
 * The layout shares the highlighted listing between both views. Once drawn, the map
 * stays mounted when a phone goes back to the list, so swapping costs no second map load.
 *
 * With a signed static picture (`staticMap`) a wide screen first shows that, with the
 * prices over it, and loads the live map only once the pointer or the focus enters the
 * map or a price is pressed. The live map is created under the picture at the same
 * camera and takes its place once its tiles are drawn, so nothing moves. A picture that
 * fails to load, or a live map that fails, gives way at once, and a window larger than
 * the picture (`STATIC_MAP_MEDIA`) has none.
 */
export const CatalogueLayout = ({
  maps,
  values,
  area,
  camera,
  staticMap,
  searchHref,
  listings,
  cameraListings,
  toolbar,
  children,
}: {
  maps: GoogleMaps;
  values: FilterValues;
  /** The area the address names, parsed by the server; `null` when it names none. */
  area: MapBounds | null;
  /** Where the map opens, worked out by the server (`initialCamera`). */
  camera: MapCamera;
  /** The signed addresses of the static map; `null` without a signing secret. */
  staticMap: StaticMap | null;
  searchHref: string;
  listings: MapListing[];
  cameraListings: MapListing[];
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
  const [view, setView] = useState<View>("list");
  const catalogueView = useMemo(() => ({ view, setView }), [view]);
  const wide = useMediaQuery(WIDE);
  // Before hydration both read `false`, so the server's picture stands until the window
  // is known to be too large for it.
  const covered = useMediaQuery(STATIC_MAP_MEDIA);
  const [drawn, setDrawn] = useState(false);
  const [reached, setReached] = useState(false);
  const [pictureFailed, setPictureFailed] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const picture = staticMap !== null && !pictureFailed && (covered || !wide);
  const visible = wide || view === "map";
  const highlight = useMemo(
    () => ({ highlighted: [hovered, focused], hover, focus }),
    [hovered, focused],
  );

  // A phone has no picture: its map is live from the moment "Map" shows it.
  if (!drawn && visible && (!picture || reached || !wide)) setDrawn(true);

  // Without a picture a wide screen draws the live map from the first render, and its
  // first tile is the catalogue's largest paint. So the map's chunk and Google's script
  // both start as soon as the page has hydrated, side by side, rather than one after the
  // other once the width is known and the chunk has mounted its provider. With one, the
  // picture is that paint and the same two start when the visitor reaches for the map.
  const loadLiveMap = useCallback(() => {
    preloadGoogleMaps(maps);
    void import("./catalogue-map");
  }, [maps]);

  useLayoutEffect(() => {
    if (picture || !window.matchMedia(WIDE).matches) return;

    loadLiveMap();
  }, [picture, loadLiveMap]);

  const reach = () => {
    if (reached) return;

    loadLiveMap();
    setReached(true);
  };

  // A price on the picture that holds the focus hands it to the same price on the live
  // map, or it would fall to the page with the picture. A price leaving from under the
  // pointer fires no `pointerleave`, so its highlight is let go here; neither does one
  // leaving with the focus and nothing to hand it to.
  //
  // Set even when no picture is drawn: a window later narrowed into `STATIC_MAP_MEDIA`
  // must not put a picture back over the live map.
  const replace = () => {
    if (replaced) return;
    setReplaced(true);
    if (!picture) return;

    hover(null);
    const held = document.activeElement;
    const id =
      held instanceof HTMLElement ? held.dataset.staticListing : undefined;
    if (id === undefined) return;

    const live = [
      ...(section.current?.querySelectorAll<HTMLElement>(
        `[data-map-listing="${CSS.escape(id)}"]`,
      ) ?? []),
    ]
      .find((label) => label.closest("[data-static-listing]") === null)
      ?.closest<HTMLElement>("button, gmp-advanced-marker");
    if (live === undefined || live === null) focus(null);
    else live.focus();
  };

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
        <div className="flex flex-col gap-x-5 gap-y-3 lg:grid lg:grid-cols-[1fr_2fr] lg:items-start">
          <div onClickCapture={followLink} className="contents lg:*:col-span-2">
            <CatalogueView value={catalogueView}>{toolbar}</CatalogueView>
          </div>

          <div
            onClickCapture={followLink}
            className={cn(
              "flex min-w-0 flex-col gap-6",
              view === "map" && "max-lg:hidden",
            )}
          >
            {children}
          </div>

          <section
            ref={section}
            aria-label="Map of the stays"
            inert={searchPending}
            onPointerEnter={picture ? reach : undefined}
            onFocus={picture ? reach : undefined}
            className={cn(
              "relative h-[70dvh] overflow-hidden rounded-xl border",
              // Wide: sticks 1rem below the toolbar and ends 1rem above the viewport's
              // bottom. The height is fixed rather than tied to the scroll, so at the end of
              // the list the grid row carries the map up with it, bottoms level.
              "lg:sticky lg:top-[calc(var(--app-header-height)+var(--sticky-toolbar-height,0px)+1rem)]",
              "lg:h-[calc(100dvh-var(--app-header-height)-var(--sticky-toolbar-height,0px)-2rem)]",
              view === "list" && "max-lg:hidden",
            )}
          >
            {picture && !replaced && (
              <StaticCatalogueMap
                urls={staticMap}
                camera={camera}
                listings={listings}
                picked={picked}
                onFailed={() => setPictureFailed(true)}
                onPick={(id) => {
                  setPicked(id);
                  reach();
                }}
              />
            )}

            {drawn ? (
              <CatalogueMap
                maps={maps}
                values={values}
                area={area}
                searchHref={searchHref}
                listings={listings}
                cameraListings={cameraListings}
                camera={camera}
                picked={picked}
                onReady={replace}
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
      </CatalogueHighlight>
    </SearchNavigation>
  );
};
