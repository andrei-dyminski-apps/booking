import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Listing, ListingPage, ListingQuery } from "@repo/contracts";
import { REQUEST_TIMEOUT_MS, ROUTER_TRANSITION_START } from "#shared/config";
import {
  holdSnapshot,
  readSnapshot,
  snapshotToSave,
  type HeldSnapshot,
} from "./catalogue-snapshot";

type Pages = {
  href: string;
  after: string | null;
  extra: ListingPage | null;
  status: "idle" | "loading" | "failed";
  added: number;
};

function initialPages(href: string, after: string | null): Pages {
  return { href, after, extra: null, status: "idle", added: 0 };
}

function historyState(): Record<string, unknown> {
  const state: unknown = window.history.state;
  return typeof state === "object" && state !== null ? { ...state } : {};
}

// Loaded with the first page to read rather than with the catalogue: see `more-stays.ts`.
const loadMoreStays = () => import("../api/more-stays");

/**
 * The browser puts no deadline of ours on a chunk, so a stalled connection would hold the
 * button on "Loading…". A chunk that arrives later still serves the next press.
 */
async function loadMoreStaysInTime() {
  let timer: number | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      reject(new Error("The chunk of more stays did not load in time"));
    }, REQUEST_TIMEOUT_MS);
  });

  try {
    return await Promise.race([loadMoreStays(), deadline]);
  } finally {
    window.clearTimeout(timer);
  }
}

export function useCataloguePages(
  href: string,
  query: ListingQuery | null,
  firstPage: ListingPage | null,
  moreButton: RefObject<HTMLButtonElement | null>,
) {
  // The pages loaded after the first one follow on from where it ends; a first page that
  // ends elsewhere now (a new search, a refreshed render) starts them again.
  const after = firstPage?.nextCursor ?? null;
  const [stored, setPages] = useState(() => initialPages(href, after));
  const pages =
    stored.href === href && stored.after === after
      ? stored
      : initialPages(href, after);
  if (pages !== stored) setPages(pages);

  const request = useRef<AbortController | null>(null);
  const scrollTo = useRef<number | null>(null);
  const held = useRef<HeldSnapshot | null>(null);
  const canRestore = firstPage !== null;
  const extra = canRestore ? pages.extra : null;
  const nextCursor = extra === null ? after : extra.nextCursor;

  useLayoutEffect(() => {
    if (!canRestore) return;

    let left = false;

    const restore = (extra: ListingPage | null, scrollY: number | null) => {
      // The last page takes the button away. A visitor standing on it goes on from the
      // first restored card, as after a press, rather than from the saved position.
      const losesFocus =
        extra?.nextCursor === null &&
        document.activeElement === moreButton.current;

      scrollTo.current = losesFocus ? null : scrollY;
      setPages({
        ...initialPages(href, after),
        extra,
        added: losesFocus ? extra.items.length : 0,
      });
    };

    const frame = window.requestAnimationFrame(() => {
      if (request.current !== null) return;
      const snapshot = readSnapshot(
        historyState().staydeskCatalogue,
        href,
        after,
      );
      if (snapshot === null) return;

      if (snapshot.extra === null) {
        restore(null, snapshot.scrollY);
        return;
      }

      const holding = holdSnapshot(snapshot, window);
      held.current = holding;

      loadMoreStays().then(
        ({ parseSavedStays }) => {
          // The visitor may have moved on while the chunk loaded, or asked for more: then
          // `loadMore` puts the held pages back itself.
          if (left || request.current !== null) return;

          holding.release();
          const saved = parseSavedStays(snapshot.extra);
          if (saved === undefined) held.current = null;
          else restore(saved, holding.scrollTarget());
        },
        // Without the chunk the catalogue stays at its first page, which still works, and
        // the saved pages stay held for the next time this entry is opened.
        (error: unknown) => {
          console.error("Could not restore the loaded stays", error);
        },
      );
    });

    return () => {
      left = true;
      window.cancelAnimationFrame(frame);
      request.current?.abort();
      request.current = null;
      scrollTo.current = null;
      held.current?.release();
      held.current = null;
    };
  }, [after, canRestore, href, moreButton]);

  useLayoutEffect(() => {
    if (scrollTo.current === null) return;
    window.scrollTo({ top: scrollTo.current, behavior: "instant" });
    scrollTo.current = null;
  }, [pages]);

  useLayoutEffect(() => {
    if (!canRestore) return;

    const save = () => {
      if (window.location.pathname + window.location.search !== href) return;

      try {
        window.history.replaceState(
          {
            ...historyState(),
            staydeskCatalogue: {
              href,
              after,
              ...snapshotToSave(extra, window.scrollY, held.current),
            },
          },
          "",
        );
      } catch {
        // History storage limits must not prevent a visitor from opening a listing.
      }
    };

    const onNavigation = (
      event: WindowEventMap[typeof ROUTER_TRANSITION_START],
    ) => {
      if (event.detail.type === "push") save();
    };

    window.addEventListener(ROUTER_TRANSITION_START, onNavigation);
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener(ROUTER_TRANSITION_START, onNavigation);
      window.removeEventListener("pagehide", save);
    };
  }, [after, canRestore, extra, href]);

  const loadMore = async () => {
    if (query === null || nextCursor === null || request.current !== null)
      return;

    const controller = new AbortController();
    request.current = controller;
    setPages({ ...pages, status: "loading", added: 0 });

    try {
      const { readMoreStays } = await loadMoreStaysInTime();
      if (controller.signal.aborted) return;

      const holding = extra === null ? held.current : null;
      const page = await readMoreStays(
        { ...query, cursor: nextCursor },
        controller.signal,
        holding?.snapshot().extra,
      );
      if (controller.signal.aborted) return;

      holding?.release();

      const previous = extra?.items ?? [];
      const seen = new Set(firstPage?.items.map(({ id }) => id));
      for (const { id } of previous) seen.add(id);
      const added: Listing[] = [];
      for (const listing of page.items) {
        if (seen.has(listing.id)) continue;
        seen.add(listing.id);
        added.push(listing);
      }

      setPages({
        href,
        after,
        extra: {
          items: [...previous, ...added],
          nextCursor: page.nextCursor === nextCursor ? null : page.nextCursor,
        },
        status: "idle",
        added: added.length,
      });
    } catch {
      if (!controller.signal.aborted) {
        setPages({ ...pages, status: "failed", added: 0 });
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  };

  const initialIds = new Set(firstPage?.items.map(({ id }) => id));
  const appended = extra?.items.filter(({ id }) => !initialIds.has(id)) ?? [];
  return {
    appended,
    nextCursor,
    loadMore,
    status: pages.status,
    // Restored pages can hold a stay the first page has by now, which is not appended.
    added: Math.min(pages.added, appended.length),
  };
}
