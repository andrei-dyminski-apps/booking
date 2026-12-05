"use client";

import { ListingFilterFields } from "#features/listing-search";
import { CATALOGUE_FILTERS_ID, ROUTES } from "#shared/config";
import type { CountryOption, FieldErrors } from "#shared/lib";
import { FiltersDialog } from "#shared/ui";
import {
  catalogueHref,
  clearedFiltersHref,
  type FilterValues,
} from "../lib/catalogue-search";

/**
 * Every filter the catalogue takes, in the popup every list's filters are drawn in
 * (`FiltersDialog`). The link it goes to is written by `catalogueHref`, the same function
 * the chips and the ordering use.
 *
 * The boxes are all behind it, so a visitor whose scripts never arrive cannot ask a
 * question of their own any more — what they can still do is read the catalogue and take a
 * filter off a search somebody sent them, because a chip is a link. That is the trade the
 * compact toolbar is: the screen above the list is two controls rather than a panel.
 */
export const CatalogueFiltersDialog = ({
  values,
  errors,
  earliest,
  countries,
  count,
}: {
  values: FilterValues;
  errors: FieldErrors;
  /** The earliest today of any zone, from the server — see `CatalogueToolbar`. */
  earliest: string;
  /** `countryOptions()`, from the server — see `CountryPicker`. */
  countries: CountryOption[];
  /** How many filters are on, for the badge on the button that opens this. */
  count: number;
}) => (
  <FiltersDialog
    title="Filter the catalogue"
    description="A search is a link: whatever is applied here ends up in the address bar and can be sent to somebody else."
    action={ROUTES.catalogue}
    externalTriggerId={CATALOGUE_FILTERS_ID}
    href={(fields) =>
      catalogueHref({
        city: fields.city ?? "",
        country: fields.country ?? "",
        from: fields.from ?? "",
        to: fields.to ?? "",
        minPrice: fields.minPrice ?? "",
        maxPrice: fields.maxPrice ?? "",
        guests: fields.guests ?? "",
        bounds: fields.bounds ?? "",
        sort: fields.sort ?? "",
      })
    }
    sort={values.sort}
    // The map's area has no box here, so with nothing else on there is nothing to clear.
    clearHref={count > 0 ? clearedFiltersHref(values) : null}
    submitLabel="Show stays"
    count={count}
  >
    <ListingFilterFields
      values={values}
      errors={errors}
      earliest={earliest}
      countries={countries}
    />
    {/* The map's area has no box, and a submit would otherwise drop it. */}
    <input type="hidden" name="bounds" defaultValue={values.bounds} />
  </FiltersDialog>
);
