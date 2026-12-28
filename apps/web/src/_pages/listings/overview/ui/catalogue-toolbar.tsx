import { countryOptions, messagesExcept, type FieldErrors } from "#shared/lib";
import { FilterToolbar, SortSelect } from "#shared/ui";
import {
  clearedFiltersHref,
  dialogFilters,
  sortOptions,
  type ActiveFilter,
  type FilterValues,
} from "../lib/catalogue-search";
import { CatalogueFiltersDialog } from "./catalogue-filters-dialog";
import { CatalogueViewToggle } from "./catalogue-view-toggle";

/**
 * Filters are set in the dialog and then shown as chips, each of which links to the same
 * search without that filter. The sort select sits beside the filters, followed on a
 * phone by the map toggle when a map is available.
 *
 * The price of putting the boxes behind a door is that a refusal would be behind it too,
 * so whatever the contract said about a filter is repeated out here, next to the chip that
 * takes it off.
 */
export const CatalogueToolbar = ({
  values,
  errors,
  filters,
  earliest,
}: {
  values: FilterValues;
  errors: FieldErrors;
  /**
   * What is currently being filtered by, read once by the page: this row draws it as chips
   * and counts it on the button that opens the dialog, and the page asks the same list
   * whether there was a filter to blame for an empty result.
   */
  filters: ActiveFilter[];
  /**
   * The earliest today of any zone (`earliestToday`), computed on the server — the bound
   * `createBookingSchema` refuses a check-in before. Not UTC's today: a listing west of
   * Greenwich still sells tonight after midnight UTC, so a search for it has to be
   * possible. A listing further east, where that night is over, may still be answered; its
   * own page draws the night as past and the form refuses it in words. Reading the clock
   * in the markup instead would make the server and the browser disagree at midnight.
   */
  earliest: string;
}) => {
  // Everything the contract refused except the ordering, which has a control of its own to
  // sit under.
  const hidden = messagesExcept(errors, "sort");
  // The map's area is a chip but not a box: the dialog's button counts only what is in the
  // dialog, and with nothing but the area on, "Clear all" would be a link to this page.
  const boxed = dialogFilters(filters).length;

  return (
    <FilterToolbar
      filters={filters}
      clearHref={boxed > 0 ? clearedFiltersHref(values) : null}
      errors={hidden}
      controlsClassName="max-lg:w-full max-lg:flex-nowrap max-lg:items-start"
    >
      <CatalogueFiltersDialog
        values={values}
        errors={errors}
        earliest={earliest}
        countries={countryOptions()}
        count={boxed}
      />

      <SortSelect options={sortOptions(values)} error={errors.sort} />
      <CatalogueViewToggle />
    </FilterToolbar>
  );
};
