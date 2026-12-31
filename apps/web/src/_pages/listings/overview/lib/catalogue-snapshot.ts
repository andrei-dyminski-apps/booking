import type { ListingPage } from "@repo/contracts";

/** What an entry of the browser's history keeps of the catalogue. */
export type CatalogueSnapshot = {
  /** The pages loaded after the first; `null` is a visitor who had only the first page. */
  extra: unknown;
  scrollY: number;
};

type View = EventTarget & { readonly scrollY: number };

/** What a visitor scrolls with. The browser puts a reloaded page back without any of it. */
const SCROLL_INPUTS = ["wheel", "touchmove", "pointerdown", "keydown"];

/**
 * `after` is the cursor the saved pages were loaded from — the end of the first page as
 * it was then. A first page rendered since that ends elsewhere would leave a gap or an
 * overlap before them, so the saved pages are dropped and the list starts again from it.
 * `extra` is still to be parsed.
 */
export function readSnapshot(
  snapshot: unknown,
  href: string,
  after: string | null,
): CatalogueSnapshot | null {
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

  return { extra: snapshot.extra, scrollY: snapshot.scrollY };
}

/**
 * A snapshot whose pages are not on the screen yet, because the chunk that parses them is
 * on its way or never came. The visitor has the first page meanwhile: once they scroll it
 * themselves, the saved position is no longer where they are.
 */
export function holdSnapshot(saved: CatalogueSnapshot, view: View) {
  let touched = false;
  let moved = false;

  const onInput = () => {
    touched = true;
  };

  const onScroll = () => {
    if (touched) moved = true;
  };

  for (const type of SCROLL_INPUTS) {
    view.addEventListener(type, onInput, { passive: true });
  }
  view.addEventListener("scroll", onScroll, { passive: true });

  return {
    /** Where to scroll once the pages are back, `null` to leave the visitor where they are. */
    scrollTarget: () => (moved ? null : saved.scrollY),
    snapshot: (): CatalogueSnapshot => ({
      extra: saved.extra,
      scrollY: moved ? view.scrollY : saved.scrollY,
    }),
    release: () => {
      for (const type of SCROLL_INPUTS) view.removeEventListener(type, onInput);
      view.removeEventListener("scroll", onScroll);
    },
  };
}

export type HeldSnapshot = ReturnType<typeof holdSnapshot>;

/**
 * What to keep of the list on the way out. Pages still held are kept as they were saved:
 * the first page alone on the screen does not mean the visitor had no more.
 */
export function snapshotToSave(
  extra: ListingPage | null,
  scrollY: number,
  held: HeldSnapshot | null,
): CatalogueSnapshot {
  return extra === null && held !== null ? held.snapshot() : { extra, scrollY };
}
