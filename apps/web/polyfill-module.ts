/**
 * Stands in for `next/dist/build/polyfills/polyfill-module` in the browser bundle (the
 * alias is in `next.config.js`). Every browser Next.js supports has what that module fills
 * in, except `URL.canParse`: Chrome 111-119, Firefox 111-114 and Safari 16.4 lack it, and
 * both Next.js and `@repo/contracts` call it.
 */
if (!("canParse" in URL)) {
  Object.assign(URL, {
    canParse(url: string | URL, base?: string | URL) {
      try {
        return Boolean(new URL(url, base));
      } catch {
        return false;
      }
    },
  });
}

export {};
