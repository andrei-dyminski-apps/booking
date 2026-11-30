"use client";

import { useId, useRef, useState, type Ref } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@repo/ui/components/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@repo/ui/components/combobox";
import { cn } from "@repo/ui/lib/utils";
import { Field, FieldError } from "@repo/ui/components/field";
import { fieldMessages, type CountryOption } from "../lib";
import { HintLabel, hintOf } from "./hint-label";

export const CountryPicker = ({
  countries,
  name,
  value,
  defaultValue = "",
  onChange,
  onBlur,
  inputRef,
  errors,
  disabled,
  clearable = true,
  description,
  className,
}: {
  /** `countryOptions()`, from the server render — see there for why not built here. */
  countries: CountryOption[];
  name: string;
  value?: string;
  defaultValue?: string;
  onChange?: (code: string) => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLButtonElement>;
  errors?: string[] | undefined;
  disabled?: boolean;
  /**
   * Whether a chosen country can be taken back to none: a filter can, a listing, which
   * requires one, cannot.
   */
  clearable?: boolean;
  description?: string;
  /** The row of the box and its clear button — where a form narrows the box. */
  className?: string;
}) => {
  const id = useId();
  const [localValue, setLocalValue] = useState(defaultValue);
  const code = value ?? localValue;
  const selected = countries.find((country) => country.value === code) ?? null;
  const errorId = errors === undefined ? undefined : `${id}-error`;
  const hint = hintOf(id, description);
  // Opening moves focus from the trigger into the popup's search box; that blur is not the
  // field being left, and reporting it would mark an empty field invalid before a choice.
  const openRef = useRef(false);

  const choose = (next: string) => {
    if (value === undefined) setLocalValue(next);
    onChange?.(next);
  };

  return (
    <Field data-invalid={errorId !== undefined}>
      <HintLabel htmlFor={id} label="Country" hint={hint} />
      <input type="hidden" name={name} value={code} disabled={disabled} />
      <div className={cn("flex items-center gap-2", className)}>
        <Combobox
          items={countries}
          value={selected}
          itemToStringLabel={(country) => country.label}
          itemToStringValue={(country) => country.value}
          onValueChange={(country) => choose(country?.value ?? "")}
          disabled={disabled}
          autoHighlight
          onOpenChange={(open) => {
            openRef.current = open;
          }}
        >
          <ComboboxTrigger
            id={id}
            ref={inputRef}
            render={<Button variant="outline" />}
            onBlur={() => {
              if (!openRef.current) onBlur?.();
            }}
            aria-invalid={errorId !== undefined}
            aria-describedby={
              [hint?.id, errorId].filter(Boolean).join(" ") || undefined
            }
            className="h-10 min-w-0 flex-1 justify-between text-base font-normal md:text-sm"
          >
            {selected !== null ? (
              <span className="truncate">{selected.label}</span>
            ) : code !== "" ? (
              // A code the list does not have — out of a URL, refused by the contract —
              // stays as it was typed, like in every other box.
              <span className="truncate">{code}</span>
            ) : (
              <span className="truncate text-muted-foreground">
                Choose a country
              </span>
            )}
          </ComboboxTrigger>
          <ComboboxContent
            aria-label="Choose a country"
            className="min-w-(--anchor-width)"
          >
            <ComboboxInput
              aria-label="Search countries"
              placeholder="Search countries"
              showTrigger={false}
            />
            <ComboboxEmpty>No countries found</ComboboxEmpty>
            <ComboboxList>
              {(country: CountryOption) => (
                <ComboboxItem key={country.value} value={country}>
                  {country.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        {clearable && code !== "" && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Clear country"
            disabled={disabled}
            onClick={() => choose("")}
          >
            <XIcon />
          </Button>
        )}
      </div>
      <FieldError id={errorId} errors={fieldMessages(errors)} />
    </Field>
  );
};
