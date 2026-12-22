import { GOOGLE_MAPS_LANGUAGE, type GoogleMaps } from "#shared/config";

type ImportLibrary = (name: string) => Promise<unknown>;

type MapsNamespace = { importLibrary?: ImportLibrary; __ib__?: () => void };

/**
 * Starts loading the Maps JavaScript API at once, instead of after the map's own chunk has
 * arrived and its `APIProvider` has mounted. On a wide screen the map is on the screen from
 * the first render and a tile of it is the catalogue's largest paint, so every hop of that
 * chain is a hop of LCP: the chunk and Google's script now load side by side.
 *
 * It is Google's dynamic library import bootstrap with the libraries named up front: a
 * `google.maps.importLibrary` stub is in place before the script is, so `APIProvider` finds
 * it, takes the API for one loaded externally and asks the stub for its libraries rather
 * than appending a script of its own — two would load the API twice. Every argument is
 * the one `APIProvider` would have loaded with, the language included (see
 * `GOOGLE_MAPS_LANGUAGE`). A second call, or one after a provider has loaded the API, does
 * nothing.
 */
export function preloadGoogleMaps({ apiKey, mapId }: GoogleMaps): void {
  const scope = window as Window & { google?: { maps?: MapsNamespace } };
  const google = (scope.google ??= {});
  const maps = (google.maps ??= {});
  if (maps.importLibrary !== undefined) return;

  // A script that failed is dropped with its promise, so the next library asked for — a
  // map mounted later in the same document — loads it again, as Google's bootstrap does.
  let loading: Promise<void> | null = null;

  const load = (): Promise<void> =>
    (loading ??= new Promise<void>((resolve, reject) => {
      const params = new URLSearchParams({
        key: apiKey,
        language: GOOGLE_MAPS_LANGUAGE,
        // The markers' library only draws an `AdvancedMarker`, which needs a Map ID.
        libraries: mapId === null ? "maps" : "maps,marker",
        callback: "google.maps.__ib__",
      });
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
      // The policy allows the script by the nonce of the page's own, as the loader does.
      script.nonce =
        document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";
      script.onerror = () => {
        script.remove();
        loading = null;
        reject(new Error("The Google Maps JavaScript API could not load."));
      };
      maps.__ib__ = resolve;
      document.head.append(script);
    }));

  // The failure reaches whoever asks for a library — the map's own fallback — rather than
  // the console as an unhandled rejection when nobody has asked yet.
  load().catch(() => undefined);

  const importLibrary: ImportLibrary = (name) =>
    load().then(() => {
      // The script replaces the stub with the API's own function once it has run.
      const library = maps.importLibrary;
      if (library === undefined || library === importLibrary)
        throw new Error("The Google Maps JavaScript API did not initialise.");

      return library(name);
    });

  maps.importLibrary = importLibrary;
}
