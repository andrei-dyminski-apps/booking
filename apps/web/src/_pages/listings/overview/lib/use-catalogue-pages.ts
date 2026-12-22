import { useLayoutEffect, useRef, useState } from "react";
import {
  listingPageSchema,
  type Listing,
  type ListingPage,
  type ListingQuery,
} from "@repo/contracts";
import { listingsApi } from "#shared/api";
import { ROUTER_TRANSITION_START } from "#shared/config";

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

/**
 * `after` is the cursor the saved pages were loaded from — the end of the first page as
 * it was then. A first page rendered since that ends elsewhere would leave a gap or an
 * overlap before them, so the saved pages are dropped and the list starts again from it.
 */
function readSnapshot(href: string, after: string | null) {
  const snapshot = historyState().staydeskCatalogue;
  if (
    typeof snapshot !== "object" ||
    snapshot === null ||
    !("href" in snapshot) ||
    snapshot.href !== href ||
    !("after" in snapshot) ||
    snapshot.after !== after ||
    !("scrollY" in snapshot) ||
    typeof snapshot.scrollY !== "number" ||
    !Number.isFinite(snapshot.scrollY) ||
    !("extra" in snapshot)
  ) {
    return null;
  }

  const extra = listingPageSchema.nullable().safeParse(snapshot.extra);
  return extra.success
    ? { extra: extra.data, scrollY: snapshot.scrollY }
    : null;
}

export function useCataloguePages(
  href: string,
  query: ListingQuery | null,
  firstPage: ListingPage | null,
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
  const canRestore = firstPage !== null;
  const extra = canRestore ? pages.extra : null;
  const nextCursor = extra === null ? after : extra.nextCursor;

  useLayoutEffect(() => {
    if (!canRestore) return;

    const frame = window.requestAnimationFrame(() => {
      if (request.current !== null) return;
      const snapshot = readSnapshot(href, after);
      if (snapshot === null) return;

      scrollTo.current = snapshot.scrollY;
      setPages({ ...initialPages(href, after), extra: snapshot.extra });
    });

    return () => {
      window.cancelAnimationFrame(frame);
      request.current?.abort();
      request.current = null;
      scrollTo.current = null;
    };
  }, [after, canRestore, href]);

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
              extra,
              scrollY: window.scrollY,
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
      const page = await listingsApi.page(
        { ...query, cursor: nextCursor },
        { cache: "no-store" },
        controller.signal,
      );
      if (controller.signal.aborted) return;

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
    added: pages.added,
  };
}
