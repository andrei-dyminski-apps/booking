import { CITY_SEARCH_MIN_LENGTH } from "@repo/contracts";
import type { CountryOption, FieldErrors } from "#shared/lib";
import { CountryPicker, FilterField } from "#shared/ui";
import type { ListingFilterValues } from "../model/listing-filters";

/**
 * The boxes of `listingQuerySchema`, as the filter dialog of either listings screen draws
 * them. Each range shares a row. The toolbar's ordering is carried by the form as a
 * hidden field of the dialog's own.
 */
export const ListingFilterFields = ({
  values,
  errors,
  earliest,
  countries,
}: {
  values: ListingFilterValues;
  errors: FieldErrors;
  /** The earliest today of any zone, from the server — see `CatalogueToolbar`. */
  earliest: string;
  /** `countryOptions()`, from the server — see `CountryPicker`. */
  countries: CountryOption[];
}) => (
  <>
    <CountryPicker
      countries={countries}
      name="country"
      defaultValue={values.country}
      errors={errors.country}
    />
    <FilterField
      name="city"
      label="City"
      type="text"
      value={values.city}
      error={errors.city}
      description={`Any part of the city's name, at least ${CITY_SEARCH_MIN_LENGTH} characters.`}
    />
    <div className="grid grid-cols-2 items-start gap-4">
      <FilterField
        name="from"
        label="Check in"
        type="date"
        min={earliest}
        value={values.from}
        error={errors.from}
      />
      <FilterField
        name="to"
        label="Check out"
        type="date"
        min={earliest}
        value={values.to}
        error={errors.to}
      />
    </div>
    <div className="grid grid-cols-2 items-start gap-4">
      <FilterField
        name="minPrice"
        label="Price from"
        type="number"
        min={0}
        step={0.01}
        value={values.minPrice}
        error={errors.minPrice}
        description="Per night."
      />
      <FilterField
        name="maxPrice"
        label="Price to"
        type="number"
        // A cent, not zero: a ceiling of nothing is a search with no answer, and the
        // contract says so with `positive()` where `minPrice` says `nonnegative()`.
        // The box agrees with it rather than sending a value it will refuse.
        min={0.01}
        step={0.01}
        value={values.maxPrice}
        error={errors.maxPrice}
        description="120.50 is a hundred and twenty fifty."
      />
    </div>
    <FilterField
      name="guests"
      label="Guests"
      type="number"
      min={1}
      value={values.guests}
      error={errors.guests}
    />
  </>
);
