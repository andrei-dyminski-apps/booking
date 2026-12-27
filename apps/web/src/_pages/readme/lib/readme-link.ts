import { REPOSITORY_URL } from "#shared/config";

/**
 * Where a link written in a file of the repository leads from the site. A section the page
 * holds is an anchor on it, whichever file the link names; anything else in the repository
 * is that file on GitHub (which sends a directory's `blob` address on to its `tree`), and
 * the README there is the repository's own page.
 */
export function readmeLink(
  href: string,
  file: string,
  anchors: ReadonlySet<string>,
): { href: string; external: boolean } {
  if (/^[a-z][a-z\d+.-]*:/i.test(href)) return { href, external: true };

  // Any origin does: only the path is read back, resolved against the file the link is in.
  const { pathname, hash } = new URL(href, `https://repository/${file}`);

  if (pathname.endsWith(".md") && anchors.has(hash.slice(1))) {
    return { href: hash, external: false };
  }

  return {
    href:
      pathname === "/README.md"
        ? `${REPOSITORY_URL}${hash}`
        : `${REPOSITORY_URL}/blob/main${pathname}${hash}`,
    external: true,
  };
}
