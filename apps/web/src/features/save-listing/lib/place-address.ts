import { COUNTRY_CODES } from "@repo/contracts";

/** One part of a Google place's address, as `Place.addressComponents` hands it over. */
export type PlaceAddressComponent = {
  longText: string | null;
  shortText: string | null;
  types: readonly string[];
};

/**
 * A picked place as the listing form reads it. Every box the form has is filled — a part
 * the place lacks is `""`, so the previous address does not linger in it — except the
 * country, which is `null` when the place names none the contract knows: the form then
 * keeps the country it had rather than guess.
 */
export type PlaceAddress = {
  addressLine1: string;
  /** The unit Google knows of, if any; `null` leaves whatever the host typed. */
  addressLine2: string | null;
  postalCode: string;
  district: string;
  city: string;
  country: string | null;
  latitude: number;
  longitude: number;
};

/**
 * Where the house number goes before the street: `221B Baker Street`, `12 rue de Rivoli`.
 * Everywhere else it follows it — `Hauptstraße 5`, `Via Roma 10`. A guess the host can
 * correct, since every box stays editable after a pick.
 */
const NUMBER_FIRST = new Set([
  "AU",
  "CA",
  "FR",
  "GB",
  "IE",
  "IN",
  "MY",
  "NZ",
  "PH",
  "SG",
  "US",
  "ZA",
]);

const DISTRICT_TYPES = ["sublocality_level_1", "sublocality", "neighborhood"];

// Not `administrative_area_level_2`: past the town it names a county, which is no city.
const CITY_TYPES = ["locality", "postal_town", "administrative_area_level_3"];

/**
 * The form's boxes out of a place's address components and its location, or `null` for a
 * place with no location — the form has no point to put the pin on then.
 */
export function placeAddress(
  components: readonly PlaceAddressComponent[],
  location: { lat: number; lng: number } | null,
): PlaceAddress | null {
  if (location === null) return null;

  const text = (type: string, short = false): string => {
    const component = components.find(({ types }) => types.includes(type));
    const value = short ? component?.shortText : component?.longText;

    return value?.trim() ?? "";
  };

  const first = (types: readonly string[]): string =>
    types.map((type) => text(type)).find((value) => value !== "") ?? "";

  const code = text("country", true).toUpperCase();
  const country = COUNTRY_CODES.includes(code) ? code : null;
  const route = text("route");
  const number = text("street_number");
  const street =
    route === ""
      ? text("premise")
      : number === ""
        ? route
        : country !== null && NUMBER_FIRST.has(country)
          ? `${number} ${route}`
          : `${route} ${number}`;
  const unit = text("subpremise");

  return {
    addressLine1: street,
    addressLine2: unit === "" ? null : unit,
    postalCode: text("postal_code"),
    district: first(DISTRICT_TYPES),
    city: first(CITY_TYPES),
    country,
    latitude: location.lat,
    longitude: location.lng,
  };
}

/**
 * Whether a picked place's city is the listing's, told apart from a spelling of the same
 * name only by case and accents — `München` and `munchen` are one city, `Munich` is not
 * recognised as it and only earns a note, never a refusal.
 */
export function sameCity(left: string, right: string): boolean {
  const folded = (city: string) =>
    city
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .trim()
      .toLocaleLowerCase("en");

  return folded(left) === folded(right);
}
