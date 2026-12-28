import { refreshSession } from "#shared/api";

/**
 * Calls a Server Action, and once more if the call was rejected and the session could be
 * renewed. An edit screen stays open longer than an access token lives, and then `proxy.ts`
 * answers the action with the login page: the transport's own retry is of no help, since
 * the refresh cookie never reaches an action. Only for an action that may run twice — one
 * whose answer was lost on the way is rejected just the same.
 */
export async function withSession<Result>(
  action: () => Promise<Result>,
): Promise<Result> {
  try {
    return await action();
  } catch (error) {
    if (!(await refreshSession())) throw error;

    return action();
  }
}
