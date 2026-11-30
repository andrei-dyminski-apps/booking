import { COUNTRY_CODES } from "@repo/contracts";

const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const KNOWN = new Set<string>(COUNTRY_CODES);

/**
 * A country's English name — or the code as it arrived when the contract does not list it.
 * `Intl` names any two letters (`ZZ` is "Unknown Region", `EU` "European Union"), and a
 * code out of a URL or a newer API is better shown as typed than renamed.
 */
export function countryName(code: string): string {
  return KNOWN.has(code) ? (REGION_NAMES.of(code) ?? code) : code;
}

export type CountryOption = { value: string; label: string };

const byName = (a: CountryOption, b: CountryOption) =>
  a.label.localeCompare(b.label, "en");

/**
 * Every country of the contract, named and sorted on the first call and kept for the rest
 * of the server process. Lazy because this module is reached through the `#shared/lib`
 * barrel by client components too, and a browser has no use for the list: it arrives as
 * props.
 */
let everyCountry: CountryOption[] | undefined;

/**
 * The countries `codes` lists — every country of the contract unless a screen offers fewer,
 * as the payout form offers Stripe's — named in English and sorted by name, for
 * `CountryPicker`. Built by the server render and handed to the client component: the
 * browser's ICU names some regions differently (Türkiye, Czechia), and its own list would
 * disagree with the markup it hydrates. The full list is built once rather than per
 * render (`everyCountry`).
 */
export function countryOptions(codes?: readonly string[]): CountryOption[] {
  if (codes === undefined) {
    everyCountry ??= COUNTRY_CODES.map((value) => ({
      value,
      label: countryName(value),
    })).sort(byName);

    return everyCountry;
  }

  return codes
    .map((value) => ({ value, label: countryName(value) }))
    .sort(byName);
}
