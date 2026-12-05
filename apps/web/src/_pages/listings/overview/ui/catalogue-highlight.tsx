"use client";

import { createContext, use, type ReactNode } from "react";

type Highlight = {
  /** The listing a pointer or the focus is on, in the list or on the map. */
  highlighted: (string | null)[];
  hover: (id: string | null) => void;
  focus: (id: string | null) => void;
};

/**
 * Which listing the list and the map are both pointing at. A card is rendered by the
 * server, so it is not handed a prop for it: the `<li>` around it reads this instead, and
 * outside a catalogue with a map nothing provides it and nothing is highlighted.
 */
export const CatalogueHighlight = createContext<Highlight>({
  highlighted: [],
  hover: () => undefined,
  focus: () => undefined,
});

/**
 * A row of the catalogue beside a map: hovering it or moving the focus into it lights up
 * its marker, and a marker under the pointer lights up the row in return.
 */
export const CatalogueItem = ({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) => {
  const { highlighted, hover, focus } = use(CatalogueHighlight);

  return (
    <li
      data-highlighted={highlighted.includes(id) ? "" : undefined}
      onPointerEnter={() => hover(id)}
      onPointerLeave={() => hover(null)}
      onFocus={() => focus(id)}
      onBlur={() => focus(null)}
      className="rounded-xl data-highlighted:ring-2 data-highlighted:ring-primary"
    >
      {children}
    </li>
  );
};
