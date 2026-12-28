/**
 * Where the browser uploads a photo to — the bucket's own origin, not this one — or `null`
 * when none is set. The policy of every page admits it (`content-security-policy.ts`), and
 * without it the listing form offers no upload: the browser would refuse to send one.
 *
 * Only the origin of the value is ever returned, and nothing for one that is no address:
 * it is written into the policy, where a path or a `;` would mean something else.
 */
export function storageUploadOrigin(): string | null {
  const value = process.env.STORAGE_UPLOAD_ORIGIN;

  if (!value || !URL.canParse(value)) return null;

  const { protocol, origin } = new URL(value);

  return protocol === "https:" || protocol === "http:" ? origin : null;
}
