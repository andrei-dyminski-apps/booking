import { NotFoundNotice } from "#shared/ui";

/**
 * What `notFound()` renders, and it is reached far more often than by a mistyped URL:
 * every id that cannot name a row arrives here (`requireId`, `orNotFound`), and so does an
 * owner's section opened by somebody who is not one — a wrong role is answered with
 * nothing rather than with a message explaining what they are missing.
 */
export const NotFoundPage = () => <NotFoundNotice />;
