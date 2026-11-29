import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/card";
import { ResetPasswordLink } from "./reset-password-link";

export const metadata: Metadata = {
  title: "Reset password",
  robots: { index: false },
};

export function ResetPasswordPage() {
  return (
    <Card className="mx-auto w-full max-w-sm">
      <CardHeader>
        <CardTitle>Reset password</CardTitle>
      </CardHeader>
      <CardContent>
        <ResetPasswordLink />
      </CardContent>
    </Card>
  );
}
