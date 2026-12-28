import type { ListingPhoto } from "@repo/contracts";

/** `items` with the one at `from` put at `to`, the rest keeping their order. */
export function moved<Item>(
  items: readonly Item[],
  from: number,
  to: number,
): Item[] {
  const rest = items.filter((_, index) => index !== from);

  return [
    ...rest.slice(0, to),
    ...items.slice(from, from + 1),
    ...rest.slice(to),
  ];
}

/**
 * The order that was asked for, over the photos there are now: another tab may have removed
 * one of them or added one, which goes last, where a new photo goes anyway.
 */
export function reordered<Item extends { id: string }>(
  items: readonly Item[],
  ids: readonly string[],
): Item[] {
  const wanted = ids.flatMap(
    (id) => items.find((item) => item.id === id) ?? [],
  );

  return [...wanted, ...items.filter((item) => !ids.includes(item.id))];
}

/** Whether `now` holds a photo visitors can be shown that was not one of those in `before`. */
export function becameReady(
  before: readonly ListingPhoto[],
  now: readonly ListingPhoto[],
): boolean {
  const known = new Set(readyIds(before));

  return readyIds(now).some((id) => !known.has(id));
}

function readyIds(photos: readonly ListingPhoto[]): string[] {
  return photos.filter(({ status }) => status === "READY").map(({ id }) => id);
}
