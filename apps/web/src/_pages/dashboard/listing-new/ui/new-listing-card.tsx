import type { ReactNode } from "react";
import { ListingFormCard } from "#features/save-listing";

/**
 * The frame of this screen — its title and line — drawn by the page around the form and
 * by the skeleton around the form's wait, so the two are one shape.
 */
export const NewListingCard = ({ children }: { children: ReactNode }) => (
  <ListingFormCard
    title="New listing"
    description="Describe the place and set a price. It goes on offer as soon as you save."
  >
    {children}
  </ListingFormCard>
);
