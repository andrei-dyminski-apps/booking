"use client";

import { useId, type ReactNode } from "react";
import { useController } from "react-hook-form";
import { createListingSchema, type ListingDetail } from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import {
  FieldError,
  FieldGroup,
  FieldSeparator,
} from "@repo/ui/components/field";
import { Input } from "@repo/ui/components/input";
import { Textarea } from "@repo/ui/components/textarea";
import { ROUTES } from "#shared/config";
import { messagesOf, useActionForm, type CountryOption } from "#shared/lib";
import { ButtonLink, CountryPicker, FormField } from "#shared/ui";
import { saveListingAction } from "../api/save-listing-action";
import { toNumber } from "../lib/to-number";
import {
  listingFormSchema,
  listingFormValues,
} from "../model/listing-form-schema";
import { CheckInFields } from "./check-in-fields";
import { NonRefundableField } from "./non-refundable-field";
import { PolicyField } from "./policy-field";
import { PricingFields } from "./pricing-fields";

/**
 * The one form two screens run: `listing` is what tells them apart, and it is also the id
 * the action is bound to. A page that passes none is creating a listing.
 *
 * `createListingSchema` validates it here and again in the action, so a title of two
 * characters or a price with three decimals is refused in the box it was typed into. The
 * schema wants numbers and a box hands over text: a capacity goes through `toNumber`, and a
 * price — typed in the currency, sent in cents — through `listingFormSchema`, which
 * converts it before the contract judges it.
 *
 * The exceptions to the default price are part of the same form and the same save: the
 * form always sends the whole set, which is what a `PATCH` carrying `pricing` replaces the
 * stored one with — a date taken off the list here is a date without a price of its own.
 */
export const ListingForm = ({
  listing,
  earliest,
  countries,
  cancelHref = ROUTES.dashboard,
  extraAction,
}: {
  listing?: ListingDetail;
  /**
   * The earliest today of any zone (`earliestToday`), from the server — not UTC's, since a
   * listing west of Greenwich still sells tonight after midnight UTC. A date price before it
   * cannot be saved, and the cached row this form is filled from can still hold one that has
   * passed since it was read — those are left off rather than handed back to be refused.
   */
  earliest: string;
  /** `countryOptions()`, from the server — see `CountryPicker`. */
  countries: CountryOption[];
  /** Where "Cancel" leads: the section of whoever is editing — an owner's or the admin's. */
  cancelHref?: string;
  /**
   * A control of the page's own drawn at the end of the button row — the edit screens put
   * the delete there. It is rendered outside the `<form>`: React bubbles a submit through
   * a portal along the component tree, so a dialog's own form nested in here would also
   * submit this one.
   */
  extraAction?: ReactNode;
}) => {
  const formId = useId();
  const { form, submit, pending, message } = useActionForm({
    action: saveListingAction.bind(null, listing?.id ?? null),
    schema: listingFormSchema,
    defaultValues: listingFormValues(listing, earliest),
  });
  const {
    field: {
      ref: countryRef,
      name: countryFieldName,
      value: country,
      onChange: onCountryChange,
      onBlur: onCountryBlur,
    },
    fieldState: countryState,
  } = useController({
    control: form.control,
    name: "country",
  });

  return (
    <div className="flex flex-col gap-5">
      {/* `method` is what a page with no scripts falls back to — see `register-form.tsx`.
          `noValidate` is the usual reason: the browser's own validation would preempt the
          contract with messages of its own. */}
      <form id={formId} method="post" onSubmit={submit} noValidate>
        <FieldGroup>
          <FormField
            form={form}
            name="title"
            label="Title"
            // The ceiling comes off the schema rather than being written down a second
            // time: the count and the sentence that refuses a title too long have to be
            // about the same number.
            limit={createListingSchema.shape.title.maxLength}
          >
            {(control) => <Input {...control} size="lg" disabled={pending} />}
          </FormField>

          <FormField
            form={form}
            name="description"
            label="Description"
            limit={createListingSchema.shape.description.maxLength}
          >
            {(control) => (
              <Textarea {...control} size="lg" rows={4} disabled={pending} />
            )}
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              form={form}
              name="city"
              label="City"
              limit={createListingSchema.shape.city.maxLength}
            >
              {(control) => <Input {...control} size="lg" disabled={pending} />}
            </FormField>
            <CountryPicker
              countries={countries}
              name={countryFieldName}
              value={country}
              onChange={(code) => {
                // A listing requires a country: a deselection keeps the one chosen.
                if (code !== "") onCountryChange(code);
              }}
              onBlur={onCountryBlur}
              inputRef={countryRef}
              errors={messagesOf(countryState.error)}
              disabled={pending}
              clearable={false}
            />
          </div>

          <FormField
            form={form}
            name="pricePerNightCents"
            label="Default price per night"
            description="To the cent: 120.50 is a hundred and twenty fifty. A night costs this unless a price below says otherwise."
          >
            {(control) => (
              <Input
                {...control}
                type="number"
                size="lg"
                inputMode="decimal"
                // The cent is the scale the contract refuses to go finer than, so the box
                // steps in cents rather than leaving the browser to allow a third decimal
                // the schema would then have to refuse.
                step="0.01"
                min="0.01"
                disabled={pending}
              />
            )}
          </FormField>

          <FormField
            form={form}
            name="capacity"
            label="Capacity"
            description="How many guests it sleeps."
            options={{ setValueAs: toNumber }}
          >
            {(control) => (
              <Input
                {...control}
                type="number"
                size="lg"
                // No `step`, which is what tells the two boxes apart: a price takes a
                // fraction and wants the keypad with a separator on it, a count does not.
                inputMode="numeric"
                min="1"
                disabled={pending}
              />
            )}
          </FormField>

          <CheckInFields
            form={form}
            pending={pending}
            creating={listing === undefined}
          />

          <PolicyField form={form} pending={pending} />

          <NonRefundableField form={form} pending={pending} />

          <FieldSeparator />

          <PricingFields form={form} pending={pending} earliest={earliest} />

          {message !== null && <FieldError>{message}</FieldError>}
        </FieldGroup>
      </form>

      {/* Stacked and full-width on a phone, an inline row from `sm` up. The submit reaches
          the form through `form` rather than by being inside it — see `extraAction`. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button type="submit" form={formId} size="lg" loading={pending}>
          {listing === undefined ? "Create listing" : "Save changes"}
        </Button>
        <ButtonLink href={cancelHref} variant="ghost" size="lg">
          Cancel
        </ButtonLink>
        {extraAction !== undefined && (
          <div className="flex flex-col sm:ml-auto">{extraAction}</div>
        )}
      </div>
    </div>
  );
};
