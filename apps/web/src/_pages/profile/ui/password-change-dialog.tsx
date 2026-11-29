"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  changePasswordFormSchema,
  passwordRequirements,
  type ChangePasswordFormInput,
} from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/components/dialog";
import { FieldError, FieldGroup } from "@repo/ui/components/field";
import { PasswordInput } from "@repo/ui/components/password-input";
import {
  ApiResponseError,
  ApiUnreachableError,
  authApi,
  refusedWith,
} from "#shared/api";
import {
  NO_FORM_ERRORS,
  clearDevicePush,
  toFormErrors,
  useActionForm,
  withDevicePushLock,
} from "#shared/lib";
import { FormField } from "#shared/ui";

export const PasswordChangeDialog = ({ userId }: { userId: string }) => {
  const [pending, setPending] = useState(false);

  return (
    <Dialog
      onOpenChange={(_open, event) => {
        if (pending) event.cancel();
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        Change password
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        showCloseButton={false}
      >
        <PasswordChangeForm userId={userId} onPendingChange={setPending} />
      </DialogContent>
    </Dialog>
  );
};

const PasswordChangeForm = ({
  userId,
  onPendingChange,
}: {
  userId: string;
  onPendingChange: (pending: boolean) => void;
}) => {
  const router = useRouter();
  const [changed, setChanged] = useState(false);
  const { form, submit, pending, message } =
    useActionForm<ChangePasswordFormInput>({
      action: async (_state, { userId, currentPassword, password }) => {
        try {
          await new Promise<void>((resolve, reject) => {
            void withDevicePushLock(async () => {
              await authApi.changePassword({
                userId,
                currentPassword,
                password,
              });
              // The form can finish while the lock still keeps push reconciliation out.
              resolve();
              await clearDevicePush();
            }).catch(reject);
          });
          return NO_FORM_ERRORS;
        } catch (error) {
          if (
            error instanceof ApiResponseError &&
            refusedWith(error, "PASSWORD_INCORRECT")
          ) {
            return {
              message: null,
              fields: { currentPassword: [error.message] },
            };
          }
          // The API may have committed the change and replaced the session before the
          // answer was lost — the transport's or the BFF's 502 — so neither outcome can be stated.
          if (
            error instanceof ApiUnreachableError ||
            (error instanceof ApiResponseError && error.code === "BAD_GATEWAY")
          )
            return {
              message:
                "We could not confirm whether your password changed. If you are signed out, sign in with your new password.",
              fields: {},
            };
          return toFormErrors(error);
        }
      },
      schema: changePasswordFormSchema,
      defaultValues: { currentPassword: "", password: "", confirmPassword: "" },
      bound: { userId },
      onSuccess: (form) => {
        form.reset();
        setChanged(true);
        router.refresh();
      },
    });

  useEffect(() => {
    onPendingChange(pending);
    return () => onPendingChange(false);
  }, [pending, onPendingChange]);

  return (
    <form method="post" onSubmit={submit} noValidate className="contents">
      <DialogHeader>
        <DialogTitle>Change password</DialogTitle>
        <DialogDescription>
          Changing your password signs you out on other devices.
        </DialogDescription>
      </DialogHeader>
      {changed ? (
        <p role="status" className="text-sm">
          Password updated.
        </p>
      ) : (
        <FieldGroup>
          <FormField
            form={form}
            name="currentPassword"
            label="Current password"
          >
            {(control) => (
              <PasswordInput
                {...control}
                autoComplete="current-password"
                disabled={pending}
              />
            )}
          </FormField>
          <FormField
            form={form}
            name="password"
            label="New password"
            description={passwordRequirements}
          >
            {(control) => (
              <PasswordInput
                {...control}
                autoComplete="new-password"
                disabled={pending}
              />
            )}
          </FormField>
          <FormField
            form={form}
            name="confirmPassword"
            label="Confirm new password"
          >
            {(control) => (
              <PasswordInput
                {...control}
                autoComplete="new-password"
                disabled={pending}
              />
            )}
          </FormField>
          {message !== null && <FieldError>{message}</FieldError>}
        </FieldGroup>
      )}
      <DialogFooter>
        <DialogClose disabled={pending} render={<Button variant="outline" />}>
          Close
        </DialogClose>
        {!changed && (
          <Button type="submit" loading={pending}>
            Save password
          </Button>
        )}
      </DialogFooter>
    </form>
  );
};
