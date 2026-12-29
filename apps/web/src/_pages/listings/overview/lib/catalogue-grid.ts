/**
 * The catalogue's grids, spelled once for the page and for its skeleton, which has to stand
 * in the same columns. Outside the page's client components, since the skeleton is drawn on
 * the server and a constant of theirs would reach it as a reference.
 */

/** The toolbar over the list and the map: a third and two thirds, from `2xl` halves. */
export const MAP_GRID =
  "flex flex-col gap-x-5 gap-y-3 lg:grid lg:grid-cols-[1fr_2fr] lg:items-start 2xl:grid-cols-2";

/** The cards of the list, in as many columns as its share of the window holds. */
export function cardGrid(besideMap: boolean): string {
  return besideMap
    ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 min-[144rem]:grid-cols-3"
    : "grid gap-4 sm:grid-cols-2";
}
