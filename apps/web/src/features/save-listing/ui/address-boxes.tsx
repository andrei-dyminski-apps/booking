import type { ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { FieldGroup, FieldLegend, FieldSet } from "@repo/ui/components/field";
import { Input } from "@repo/ui/components/input";
import { FormField } from "#shared/ui";
import type {
  AddressFormOutput,
  AddressFormValues,
} from "../model/listing-form-schema";

/**
 * The boxes of the address. With `pin` given — even as `null`, a pin not placed yet — they
 * are the mapped form, whose coordinates the pick and the pin write; without, the
 * coordinates are typed. `search` sits above the boxes, `footer` below them.
 */
export const AddressBoxes = ({
  pending,
  readOnly,
  search,
  pin,
  footer,
}: {
  pending: boolean;
  readOnly: boolean;
  search?: ReactNode;
  pin?: ReactNode;
  footer?: ReactNode;
}) => {
  const form = useFormContext<AddressFormValues, unknown, AddressFormOutput>();

  // `autoComplete="off"` on every box: this is the property's address, and a browser
  // reading the labels would otherwise fill in the host's own.

  return (
    <FieldSet>
      <FieldLegend>Address for check-in</FieldLegend>
      <p className="text-sm text-muted-foreground">
        Shown to guests on their confirmed booking. The listing page shows only
        the area around it, never the address or the exact point.
      </p>
      <FieldGroup>
        {search}
        <FormField
          form={form}
          name="address.addressLine1"
          label="Street address"
        >
          {(control) => (
            <Input
              {...control}
              size="lg"
              disabled={pending}
              readOnly={readOnly}
              autoComplete="off"
            />
          )}
        </FormField>
        <FormField
          form={form}
          name="address.addressLine2"
          label="Apartment, unit or building"
        >
          {(control) => (
            <Input
              {...control}
              size="lg"
              disabled={pending}
              readOnly={readOnly}
              autoComplete="off"
            />
          )}
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField form={form} name="address.postalCode" label="Postal code">
            {(control) => (
              <Input
                {...control}
                size="lg"
                disabled={pending}
                readOnly={readOnly}
                autoComplete="off"
              />
            )}
          </FormField>
          <FormField form={form} name="address.district" label="District">
            {(control) => (
              <Input
                {...control}
                size="lg"
                disabled={pending}
                readOnly={readOnly}
                autoComplete="off"
              />
            )}
          </FormField>
        </div>
        {pin === undefined ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField form={form} name="address.latitude" label="Latitude">
              {(control) => (
                <Input
                  {...control}
                  size="lg"
                  inputMode="decimal"
                  readOnly={readOnly}
                  autoComplete="off"
                  disabled={pending}
                />
              )}
            </FormField>
            <FormField form={form} name="address.longitude" label="Longitude">
              {(control) => (
                <Input
                  {...control}
                  size="lg"
                  inputMode="decimal"
                  readOnly={readOnly}
                  autoComplete="off"
                  disabled={pending}
                />
              )}
            </FormField>
          </div>
        ) : (
          pin
        )}
        {footer}
      </FieldGroup>
    </FieldSet>
  );
};
