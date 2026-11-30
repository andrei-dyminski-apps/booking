"use client";

import { useController } from "react-hook-form";
import {
  openPayoutAccountSchema,
  type OpenPayoutAccountInput,
} from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import { FieldError, FieldGroup } from "@repo/ui/components/field";
import { messagesOf, useActionForm, type CountryOption } from "#shared/lib";
import { CountryPicker } from "#shared/ui";
import { openAccountAction } from "../api/open-account-action";

/**
 * The step before Stripe's onboarding: the country the host's payout account is opened in.
 * Stripe fixes it when the account is opened and asks for that country's details, so the
 * host picks it here once. `CountryPicker` searches by name and the controller submits the
 * selected country's code.
 */
export const OpenAccountForm = ({
  countries,
}: {
  countries: CountryOption[];
}) => {
  const { form, submit, pending, message } =
    useActionForm<OpenPayoutAccountInput>({
      action: openAccountAction,
      schema: openPayoutAccountSchema,
      defaultValues: { country: undefined },
    });
  const {
    field: { ref, value },
    fieldState,
  } = useController({ control: form.control, name: "country" });

  return (
    // `method` and `noValidate` for the reasons `booking-form.tsx` gives.
    <form
      method="post"
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-6 rounded-xl border p-4 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">Set up payouts</h2>
        <p className="text-sm text-muted-foreground">
          Choose your country to continue to Stripe&apos;s onboarding form.
        </p>
      </div>

      <FieldGroup>
        <CountryPicker
          countries={countries}
          name="country"
          value={value ?? ""}
          onChange={(code) => {
            if (code !== "") {
              form.setValue("country", code, { shouldValidate: true });
            }
          }}
          inputRef={ref}
          errors={messagesOf(fieldState.error)}
          disabled={pending}
          clearable={false}
          description="Where you live, or where your business is registered. Stripe asks for that country's details, pays out in its currency, and it cannot be changed later."
          className="sm:max-w-sm"
        />

        {message !== null && <FieldError>{message}</FieldError>}
      </FieldGroup>

      <div>
        <Button type="submit" loading={pending} className="w-full sm:w-auto">
          Continue
        </Button>
      </div>
    </form>
  );
};
