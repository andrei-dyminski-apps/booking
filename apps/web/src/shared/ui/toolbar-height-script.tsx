// Measures the sticky toolbar and writes its height where `globals.css` reads it until
// `StickyToolbar` publishes its own. It runs at the start of the body, before any toolbar
// is parsed, and a toolbar streamed in behind a skeleton sits in a hidden container until
// React reveals it from inside a frame, after animation callbacks would have run. So it
// watches with a mutation observer, whose callback is a microtask: it measures the toolbar
// before the first frame that shows it is laid out and painted. It measures again on
// every change rather than once, because a chunk of the stream may end in the middle of
// the toolbar, and stops once the toolbar has written its own height. A page with no
// toolbar stops watching once it has loaded.
const SCRIPT = `(() => {
  const root = document.documentElement;
  let written = 0;
  const write = () => {
    if (root.style.getPropertyValue("--sticky-toolbar-height") !== "") return true;
    const toolbar = document.querySelector("[data-sticky-toolbar]");
    const height = toolbar === null ? 0 : toolbar.offsetHeight;
    if (height > 0 && height !== written) {
      root.style.setProperty("--sticky-toolbar-first-height", height + "px");
      written = height;
    }
    return false;
  };
  const observer = new MutationObserver(() => {
    if (write()) observer.disconnect();
  });
  observer.observe(root, { childList: true, subtree: true });
  addEventListener(
    "load",
    () => {
      if (document.querySelector("[data-sticky-toolbar]") === null) observer.disconnect();
    },
    { once: true },
  );
})();`;

/**
 * The sticky toolbar's height before hydration. `StickyToolbar` measures itself in an
 * effect, so until the page hydrates `--sticky-toolbar-height` would be 0, and whatever is
 * sized by it would be drawn once without the toolbar and again with it: the catalogue's
 * map is a toolbar shorter at first, and the static picture centred in it moves up by half
 * the toolbar — a layout shift. This inline script writes the measured height before the
 * first frame the toolbar is painted in, so the two frames agree.
 *
 * Synchronous on purpose, and rendered once by the root layout, which already holds the
 * request's CSP nonce for the theme's script. A component that awaited the nonce itself
 * would hold the page it sits on back from the first flush of the stream, so the
 * skeleton would be painted before the page — on a phone, a largest paint seconds later.
 */
export const ToolbarHeightScript = ({
  nonce,
}: {
  nonce: string | undefined;
}) => (
  <script
    nonce={nonce}
    // The browser hides a nonce from the DOM once it has used it.
    suppressHydrationWarning
    dangerouslySetInnerHTML={{ __html: SCRIPT }}
  />
);
