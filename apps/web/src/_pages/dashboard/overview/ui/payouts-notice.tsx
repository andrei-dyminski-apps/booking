import { WalletIcon } from "lucide-react";
import { ROUTES } from "#shared/config";
import { ButtonLink } from "#shared/ui";

/** "Set up payouts", until the host's account can receive transfers. */
export const PayoutsNotice = () => (
  <div className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium">Set up payouts to get paid</p>
      <p className="text-sm text-muted-foreground">
        Your listings take bookings as usual; what they earn waits until Stripe
        knows where to send it.
      </p>
    </div>
    <ButtonLink
      href={ROUTES.payouts}
      variant="outline"
      className="w-full sm:w-auto"
    >
      <WalletIcon />
      Set up payouts
    </ButtonLink>
  </div>
);
