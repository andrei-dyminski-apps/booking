import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { mapBoundsParam, type MapBounds } from "@repo/contracts";
import { ROUTER_TRANSITION_START } from "#shared/config";
import { catalogueHref, type FilterValues } from "./catalogue-search";
import {
  areaOfView,
  cameraTarget,
  fitsAtZoom,
  WORLD_CENTER,
  WORLD_ZOOM,
  type MapCamera,
} from "./map-camera";
import type { MapListing } from "./map-listing";

const WRITE_DELAY_MS = 500;
const CAMERA_KEYS = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "+",
  "=",
  "-",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

type Movement = {
  generation: number;
  url: string;
  before: string | null;
  bounds: string | null;
  width: number;
  height: number;
};

export type CatalogueNavigation = { generation: number; pending: boolean };

type MapSearch = { origin: Movement; write: () => void };

/** The area this view writes into the address, on the grid of its zoom (`areaOfView`). */
function viewport(map: google.maps.Map): string | null {
  const bounds = map.getBounds()?.toJSON();
  const zoom = map.getZoom();

  return bounds === undefined || zoom === undefined
    ? null
    : mapBoundsParam(areaOfView(bounds, zoom), "outward");
}

/** Whether the map stands where the server's camera put it — it was created there. */
function showsCamera(map: google.maps.Map, camera: MapCamera): boolean {
  const center = map.getCenter();

  return (
    center !== undefined &&
    map.getZoom() === camera.zoom &&
    Math.abs(center.lat() - camera.center.lat) < 1e-6 &&
    Math.abs(center.lng() - camera.center.lng) < 1e-6
  );
}

function hasSize(container: HTMLElement): boolean {
  return container.clientWidth > 0 && container.clientHeight > 0;
}

/**
 * Follow the address when Google has a visible map to fit. Only a gesture made on the
 * map can schedule a search, and the gesture ends once the camera is idle again, so a
 * later resize of the map is not mistaken for one. Keep the area waiting to be written
 * independently of the current gesture so an info window can move the camera without
 * dropping that search.
 */
export function useCatalogueCamera({
  map,
  visible,
  values,
  area,
  searchHref,
  listings,
  camera,
  navigation,
}: {
  map: google.maps.Map | null;
  visible: boolean;
  values: FilterValues;
  area: MapBounds | null;
  searchHref: string;
  listings: MapListing[];
  /** The camera the server worked out for this search, which the map was created at. */
  camera: MapCamera;
  navigation: RefObject<CatalogueNavigation>;
}): () => void {
  const router = useRouter();
  const target = useMemo(() => cameraTarget(area, listings), [area, listings]);
  const fitted = useRef<{ map: google.maps.Map; key: string } | null>(null);
  const ownSearch = useRef<string | null>(null);
  // A navigation the catalogue did not start — the site menu, Back — is on its way. Until
  // it commits, the map writes nothing: a replace would discard it.
  const foreign = useRef(false);
  const previousSearch = useRef(searchHref);
  const movement = useRef<Movement | null>(null);
  const queued = useRef<MapSearch | null>(null);
  const pointers = useRef(new Set<number>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stopTimer = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  const schedule = useCallback(() => {
    const search = queued.current;
    if (
      search === null ||
      timer.current !== undefined ||
      movement.current !== null ||
      pointers.current.size > 0
    )
      return;

    timer.current = setTimeout(search.write, WRITE_DELAY_MS);
  }, []);

  const cancel = useCallback(() => {
    movement.current = null;
    queued.current = null;
    stopTimer();
  }, [stopTimer]);

  const endGesture = useCallback(() => {
    movement.current = null;
    schedule();
  }, [schedule]);

  useEffect(() => {
    if (previousSearch.current !== searchHref) {
      previousSearch.current = searchHref;
      const fromThisMap = ownSearch.current === searchHref;
      ownSearch.current = null;

      if (fromThisMap && map !== null && fitted.current?.map === map) {
        // A later gesture can already be in progress when this search arrives.
        fitted.current = { map, key: target.key };
        if (movement.current !== null) {
          movement.current.url = window.location.href;
        }
        if (queued.current !== null) {
          queued.current.origin.url = window.location.href;
        }
      } else {
        // A gesture can move the camera before navigation cancels its pending search.
        fitted.current = null;
        cancel();
      }
    }

    if (map === null || !visible) return;

    const container = map.getDiv();

    const fit = () => {
      if (!hasSize(container)) return false;

      const alreadyFitted =
        fitted.current?.map === map && fitted.current.key === target.key;
      if (alreadyFitted) return true;

      fitted.current = { map, key: target.key };
      // The map was created at the server's camera for this target, the one the static
      // picture under it was drawn at: fitting again to the measured size could move it a
      // zoom step away from the picture it replaces. Only while the measured map still
      // holds the whole target at that zoom — the server assumed a size, and a phone's map
      // is narrower than that.
      if (
        camera.key === target.key &&
        showsCamera(map, camera) &&
        (target.bounds === null ||
          fitsAtZoom(
            target.bounds,
            { width: container.clientWidth, height: container.clientHeight },
            target.padding,
            camera.zoom,
          ))
      )
        return true;
      // The view already writes the area the address names — a filter, an ordering or a
      // page changed beside it. Fitting that area again would zoom out a step, since it
      // was widened to the grid and no longer fits the view it came from.
      if (viewport(map) === target.key) return true;

      cancel();
      if (target.bounds === null) {
        map.moveCamera({ center: WORLD_CENTER, zoom: WORLD_ZOOM });
      } else {
        map.fitBounds(target.bounds, target.padding);
      }
      return true;
    };

    if (fit()) return;

    const observer = new ResizeObserver(() => {
      if (fit()) observer.disconnect();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map, visible, searchHref, target, camera, cancel]);

  // Every committed navigation renders the page anew, and its list is a new array even at
  // the same address — a link to the catalogue from the catalogue — so that is the commit.
  useEffect(() => {
    foreign.current = false;
  }, [searchHref, listings]);

  const write = useEffectEvent((bounds: string, origin: Movement) => {
    const sent = ownSearch.current;
    const url = window.location.href;
    const ownUrl =
      sent === null ? null : new URL(sent, window.location.origin).href;

    cancel();
    if (
      foreign.current ||
      navigation.current.pending ||
      origin.generation !== navigation.current.generation ||
      (origin.url !== url && ownUrl !== url)
    ) {
      return;
    }

    const href =
      bounds === values.bounds
        ? searchHref
        : catalogueHref({ ...values, bounds });
    if (href === (sent ?? searchHref)) return;

    ownSearch.current = href;
    router.replace(href, { scroll: false });
  });

  const recordBounds = useEffectEvent((map: google.maps.Map) => {
    const origin = movement.current;
    const container = map.getDiv();
    if (
      origin === null ||
      foreign.current ||
      navigation.current.pending ||
      origin.generation !== navigation.current.generation ||
      !visible ||
      !hasSize(container)
    )
      return;

    if (
      origin.width !== container.clientWidth ||
      origin.height !== container.clientHeight
    ) {
      endGesture();
      return;
    }

    const bounds = viewport(map);
    if (bounds === null || bounds === origin.bounds) return;

    origin.bounds = bounds;
    queued.current =
      bounds === origin.before
        ? null
        : { origin, write: () => write(bounds, origin) };
  });

  useEffect(() => {
    if (!visible) {
      pointers.current.clear();
      endGesture();
    }
  }, [visible, endGesture]);

  useEffect(() => {
    if (map === null) return;

    const container = map.getDiv();
    const activePointers = pointers.current;
    let lastClick: Movement | null = null;
    let inputExpiry: ReturnType<typeof setTimeout> | undefined;

    // At a zoom limit an input can leave the camera still and emit no idle event.
    const expireUnmovedInput = () => {
      clearTimeout(inputExpiry);
      inputExpiry = setTimeout(() => {
        if (activePointers.size === 0 && movement.current?.bounds === null) {
          endGesture();
        }
      }, WRITE_DELAY_MS);
    };

    const begin = (event: Event) => {
      if (event instanceof KeyboardEvent && !CAMERA_KEYS.has(event.key)) return;
      if (foreign.current || navigation.current.pending) return;

      if (event.type === "pointerdown" && event instanceof PointerEvent) {
        if (event.button !== 0) return;

        activePointers.add(event.pointerId);
      }

      stopTimer();
      const { generation } = navigation.current;
      const url = window.location.href;
      expireUnmovedInput();
      const current = movement.current;
      if (current?.generation === generation && current.url === url) return;

      const waiting = queued.current?.origin;
      movement.current = {
        generation,
        url,
        // A second gesture can start before the first one's area reaches the URL.
        before:
          waiting?.generation === generation && waiting.url === url
            ? waiting.before
            : viewport(map),
        bounds: null,
        width: container.clientWidth,
        height: container.clientHeight,
      };
    };

    // Keyboard and assistive activation of the zoom buttons arrives as a click
    // without a pointer press. Capture it before Google changes the zoom.
    const activateControl = (event: MouseEvent) => {
      if (
        event.detail === 0 &&
        event.target instanceof Element &&
        event.target.closest("button, [role='button']") !== null
      ) {
        begin(event);
      }
    };

    // Whether the camera has stopped since it last moved. Inertia keeps a released drag
    // going, so a gesture ends when the map is idle with no pointer down rather than on the
    // release itself. A movement left open past that would take the next change of the
    // map's size — a phone's address bar collapsing under `dvh` — for a pan of its own.
    let settled = true;

    // Only a movement that moved the camera ends here: a plain click still has to reach
    // the click listener below, which keeps it for a double-click zoom.
    const settle = () => {
      if (
        settled &&
        activePointers.size === 0 &&
        movement.current !== null &&
        movement.current.bounds !== null
      ) {
        endGesture();
      }
    };

    const endPointer = (event: PointerEvent) => {
      if (!activePointers.delete(event.pointerId)) return;

      expireUnmovedInput();
      settle();
      schedule();
    };

    const releasePointers = () => {
      activePointers.clear();
      expireUnmovedInput();
      settle();
      schedule();
    };

    const changed = map.addListener("bounds_changed", () => {
      settled = false;
      recordBounds(map);
    });
    const idle = map.addListener("idle", () => {
      settled = true;
      settle();
    });

    // Google may emit click before double-click zoom. Keep its starting bounds
    // without treating the ordinary click itself as a camera gesture.
    const clicked = map.addListener("click", () => {
      const origin = movement.current;
      if (
        origin === null ||
        (origin.bounds !== null && origin.bounds !== origin.before)
      ) {
        return;
      }

      lastClick = origin;
      endGesture();
    });
    const doubleClicked = map.addListener("dblclick", () => {
      if (
        movement.current === null &&
        !navigation.current.pending &&
        lastClick?.generation === navigation.current.generation &&
        lastClick.url === window.location.href
      ) {
        stopTimer();
        movement.current = lastClick;
      }
      lastClick = null;
    });

    const restore = () => {
      lastClick = null;
      ownSearch.current = null;
      activePointers.clear();
      clearTimeout(inputExpiry);
      cancel();
    };

    const onNavigation = ({
      detail: { href, type },
    }: WindowEventMap[typeof ROUTER_TRANSITION_START]) => {
      if (type === "replace" && href === ownSearch.current) return;

      restore();
      // The catalogue's own transition is already marked pending by its layout.
      if (!navigation.current.pending) {
        foreign.current = true;
        navigation.current.generation += 1;
      }
    };

    container.addEventListener("pointerdown", begin, true);
    container.addEventListener("wheel", begin, {
      capture: true,
      passive: true,
    });
    container.addEventListener("keydown", begin, true);
    container.addEventListener("click", activateControl, true);
    window.addEventListener("pointerup", endPointer, true);
    window.addEventListener("pointercancel", endPointer, true);
    window.addEventListener("blur", releasePointers);
    window.addEventListener("popstate", restore);
    window.addEventListener(ROUTER_TRANSITION_START, onNavigation);

    return () => {
      changed.remove();
      idle.remove();
      clicked.remove();
      doubleClicked.remove();
      container.removeEventListener("pointerdown", begin, true);
      container.removeEventListener("wheel", begin, true);
      container.removeEventListener("keydown", begin, true);
      container.removeEventListener("click", activateControl, true);
      window.removeEventListener("pointerup", endPointer, true);
      window.removeEventListener("pointercancel", endPointer, true);
      window.removeEventListener("blur", releasePointers);
      window.removeEventListener("popstate", restore);
      window.removeEventListener(ROUTER_TRANSITION_START, onNavigation);
      activePointers.clear();
      clearTimeout(inputExpiry);
      cancel();
    };
  }, [map, navigation, cancel, endGesture, schedule, stopTimer]);

  return endGesture;
}
