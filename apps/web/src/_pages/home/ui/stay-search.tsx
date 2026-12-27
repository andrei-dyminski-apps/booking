"use client";

import { SearchIcon } from "lucide-react";
import { Button } from "@repo/ui/components/button";
import { Field, FieldLabel } from "@repo/ui/components/field";
import { Input } from "@repo/ui/components/input";
import { ROUTES } from "#shared/config";
import { filtersHref } from "#shared/lib";
import { FilterForm } from "#shared/ui";

const BOXES = [
  { name: "city", label: "City", type: "text" },
  { name: "from", label: "Check in", type: "date" },
  { name: "to", label: "Check out", type: "date" },
  { name: "guests", label: "Guests", type: "number" },
] as const;

/**
 * The first search of a visit: the four boxes most stays are found by, leading to the
 * catalogue with the rest of its filters. Nothing is checked here — a search the contract
 * refuses is answered by the catalogue, which says what is wrong beside its own boxes.
 */
export const StaySearch = ({
  earliest,
}: {
  /** The earliest today of any zone (`earliestToday`), from the server. */
  earliest: string;
}) => (
  <search
    aria-label="Find a stay"
    className="grid w-full items-end gap-4 rounded-xl border bg-card p-4 min-[24rem]:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]"
  >
    <FilterForm
      action={ROUTES.catalogue}
      href={(fields) => filtersHref(ROUTES.catalogue, fields)}
    >
      {BOXES.map(({ name, label, type }) => (
        <Field
          key={name}
          // Only the dates share a row until everything fits on one.
          className={type === "date" ? undefined : "max-lg:col-span-full"}
        >
          <FieldLabel htmlFor={`search-${name}`}>{label}</FieldLabel>
          <Input
            id={`search-${name}`}
            name={name}
            type={type}
            size="lg"
            min={type === "date" ? earliest : type === "number" ? 1 : undefined}
            inputMode={type === "number" ? "numeric" : undefined}
          />
        </Field>
      ))}
      <Button type="submit" size="lg" className="max-lg:col-span-full">
        <SearchIcon />
        Search stays
      </Button>
    </FilterForm>
  </search>
);
