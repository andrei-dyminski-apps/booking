import { REPOSITORY_URL } from "#shared/config";

/**
 * Where a link of the README leads from the site. An anchor the page holds stays on it;
 * an anchor it left out is the README's on GitHub, and a path is a file of the repository
 * there (GitHub sends a directory's `blob` address on to its `tree`).
 */
export function readmeLink(
  href: string,
  anchors: ReadonlySet<string>,
): { href: string; external: boolean } {
  if (href.startsWith("#")) {
    return anchors.has(href.slice(1))
      ? { href, external: false }
      : { href: `${REPOSITORY_URL}${href}`, external: true };
  }

  if (/^[a-z][a-z\d+.-]*:/i.test(href)) return { href, external: true };

  return {
    href: `${REPOSITORY_URL}/blob/main/${href.replace(/^\.?\//, "")}`,
    external: true,
  };
}
