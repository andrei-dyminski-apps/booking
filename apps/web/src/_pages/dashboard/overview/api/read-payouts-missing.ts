import { HostAccountStatus } from "@repo/contracts";
import { ApiResponseError, ApiUnreachableError, payoutsApi } from "#shared/api";

/**
 * Whether the host still has payouts to set up. An account that cannot be read counts as
 * set up: the dashboard draws no notice rather than failing over a row its listings do not
 * depend on, and the payouts page is where the status matters.
 */
export async function readPayoutsMissing(): Promise<boolean> {
  try {
    return (await payoutsApi.account()).status !== HostAccountStatus.ENABLED;
  } catch (error) {
    if (
      error instanceof ApiResponseError ||
      error instanceof ApiUnreachableError
    ) {
      return false;
    }

    throw error;
  }
}
