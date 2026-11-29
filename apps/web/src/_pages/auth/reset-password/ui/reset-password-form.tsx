"use client";

import {
  passwordRequirements,
  resetPasswordSchema,
  type ResetPasswordInput,
} from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import { FieldError, FieldGroup } from "@repo/ui/components/field";
import { PasswordInput } from "@repo/ui/components/password-input";
import { useActionForm } from "#shared/lib";
import { FormField } from "#shared/ui";
import { resetPasswordAction } from "../api/reset-password-action";

export function ResetPasswordForm({ token }: { token: string }) {
  const { form, submit, pending, message } = useActionForm<ResetPasswordInput>({
    action: (_state, values) => resetPasswordAction(values),
    schema: resetPasswordSchema,
    defaultValues: { password: "" },
    bound: { token },
  });

  return (
    <form method="post" onSubmit={submit} noValidate>
      <FieldGroup>
        <FormField
          form={form}
          name="password"
          label="New password"
          description={passwordRequirements}
        >
          {(control) => (
            <PasswordInput
              {...control}
              size="lg"
              autoComplete="new-password"
              disabled={pending}
            />
          )}
        </FormField>
        {message !== null && <FieldError>{message}</FieldError>}
        <Button type="submit" size="lg" loading={pending}>
          Reset password
        </Button>
      </FieldGroup>
    </form>
  );
}
