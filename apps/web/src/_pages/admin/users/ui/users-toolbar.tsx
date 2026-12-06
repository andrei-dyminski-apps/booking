import { messagesExcept, type FieldErrors } from "#shared/lib";
import { FilterToolbar, SortSelect } from "#shared/ui";
import {
  clearedFiltersHref,
  sortOptions,
  type ActiveFilter,
  type FilterValues,
} from "../lib/users-search";
import { UsersFiltersDialog } from "./users-filters-dialog";

/**
 * The head of the users screen: the button that opens every filter, the ordering, and the
 * chips — with whatever the contract refused repeated out here, because the boxes it
 * belongs to are behind a closed door.
 */
export const UsersToolbar = ({
  values,
  errors,
  filters,
}: {
  values: FilterValues;
  errors: FieldErrors;
  filters: ActiveFilter[];
}) => {
  const hidden = messagesExcept(errors, "sort");

  return (
    <FilterToolbar
      filters={filters}
      clearHref={clearedFiltersHref(values)}
      errors={hidden}
    >
      <UsersFiltersDialog
        values={values}
        errors={errors}
        count={filters.length}
      />

      <SortSelect options={sortOptions(values)} error={errors.sort} />
    </FilterToolbar>
  );
};
