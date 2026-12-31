import {
  BASIS_POINTS,
  PAYOUT_DELAY_HOURS,
  PLATFORM_FEE_BPS,
} from "@repo/contracts";
import { countOf } from "#shared/lib";

// Divided once, by the basis points in a percent: a rate taken as a fraction and then
// multiplied back is 14.499999999999998 for 1450.
const FEE_PERCENT = PLATFORM_FEE_BPS / (BASIS_POINTS / 100);

/** The top of the screen, spelled once for the page and for its skeleton. */
export const PAYOUTS_HEADING = {
  title: "Payouts",
  description: `Guests pay the site; you are paid your share ${countOf(PAYOUT_DELAY_HOURS, "hour")} after each stay begins — everything left after refunds, less the site's ${String(FEE_PERCENT)}%.`,
};
