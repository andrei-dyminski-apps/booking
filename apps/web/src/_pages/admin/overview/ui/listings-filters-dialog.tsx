"use client";

import { LookupKind, type LookupOption } from "@repo/contracts";
import { ListingFilterFields } from "#features/listing-search";
import { ROUTES } from "#shared/config";
import type { CountryOption, FieldErrors } from "#shared/lib";
import { FiltersDialog, LookupField } from "#shared/ui";
import {
  listingsHref,
  clearedFiltersHref,
  type FilterValues,
} from "../lib/listings-search";

/**
 * Every filter of the admin's listings, in the popup every list's filters are drawn in —
 * the catalogue's boxes plus the owner.
 */
export const ListingsFiltersDialog = ({
  values,
  errors,
  earliest,
  countries,
  count,
  owner,
}: {
  values: FilterValues;
  errors: FieldErrors;
  /** The earliest today of any zone, from the server — see `CatalogueToolbar`. */
  earliest: string;
  /** `countryOptions()`, from the server — see `CountryPicker`. */
  countries: CountryOption[];
  /** How many filters are on, for the badge on the button that opens this. */
  count: number;
  /** The owner, where the page resolved `ownerId` to an account. */
  owner: LookupOption | undefined;
}) => (
  <FiltersDialog
    title="Filter the listings"
    action={ROUTES.admin}
    href={(fields) =>
      listingsHref({
        ownerId: fields.ownerId ?? "",
        city: fields.city ?? "",
        country: fields.country ?? "",
        from: fields.from ?? "",
        to: fields.to ?? "",
        minPrice: fields.minPrice ?? "",
        maxPrice: fields.maxPrice ?? "",
        guests: fields.guests ?? "",
        sort: fields.sort ?? "",
      })
    }
    sort={values.sort}
    clearHref={clearedFiltersHref(values)}
    submitLabel="Show listings"
    count={count}
  >
    <LookupField
      name="ownerId"
      label="Owner"
      kind={LookupKind.owners}
      value={values.ownerId}
      valueOption={owner}
      error={errors.ownerId}
      placeholder="A name or an address, or an account's id"
      description="Any part of the owner's name or email, or the whole id from the address of their page."
    />
    <ListingFilterFields
      values={values}
      errors={errors}
      earliest={earliest}
      countries={countries}
    />
  </FiltersDialog>
);
