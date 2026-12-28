"use client";

import { createContext, use } from "react";
import { ListIcon, MapIcon } from "lucide-react";
import { Button } from "@repo/ui/components/button";

export type View = "list" | "map";

/** Which of the two a phone shows; `null` where the page has no map to swap to. */
export const CatalogueView = createContext<{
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
