import { NONCE_HEADER } from "../config";

// Measures the toolbar and writes its height where `globals.css` reads it until
// `StickyToolbar` publishes its own. The toolbar is found by its attribute rather than
// beside this script: the script is a segment of its own in the stream, since it waits for
// the nonce, and it may run before the toolbar arrives or while the toolbar is still in a
// hidden container behind a skeleton. React reveals that from inside a frame, after
// animation callbacks would have run; a mutation observer's callback is a microtask, so it
// measures the revealed toolbar before that frame is laid out and painted.
const SCRIPT = `(() => {
  const write = () => {
    const toolbar = document.querySelector("[data-sticky-toolbar]");
    const height = toolbar === null ? 0 : toolbar.offsetHeight;
    if (height === 0) return false;
    document.documentElement.style.setProperty("--sticky-toolbar-first-height", height + "px");
    return true;
  };
  if (write()) return;
  const observer = new MutationObserver(() => {
    if (write()) observer.disconnect();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();`;

/**
 * The toolbar's height before hydration. `StickyToolbar` measures itself in an effect, so
 * until the page hydrates `--sticky-toolbar-height` would be 0, and whatever is sized by
 * it would be drawn once without the toolbar and again with it: the catalogue's map is a
 * toolbar shorter at first, and the static picture centred in it moves up by half the
 * toolbar — a layout shift. This inline script writes the measured height before the
 * first frame the toolbar is painted in, so the two frames agree.
 *
 * Server only: it carries the request's CSP nonce, like the theme's script. `next/headers`
 * is imported lazily for the same reason as in the root layout — client modules reach
 * this file through the segment's index.
 */
export const ToolbarHeightScript = async () => {
  const { headers } = await import("next/headers");
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;

  return (
    <script
      nonce={nonce}
      // The browser hides a nonce from the DOM once it has used it.
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: SCRIPT }}
    />
  );
};
