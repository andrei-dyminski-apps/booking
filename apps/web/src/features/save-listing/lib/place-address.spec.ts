import { describe, expect, it } from "vitest";
import {
  placeAddress,
  sameCity,
  type PlaceAddressComponent,
} from "./place-address";

const part = (
  types: string[],
  longText: string,
  shortText = longText,
): PlaceAddressComponent => ({ types, longText, shortText });

const berlin = [
  part(["street_number"], "5"),
  part(["route"], "Hauptstraße", "Hauptstr."),
  part(["sublocality_level_1", "sublocality", "political"], "Mitte"),
  part(["locality", "political"], "Berlin"),
  part(["administrative_area_level_1", "political"], "Berlin", "BE"),
  part(["country", "political"], "Germany", "DE"),
  part(["postal_code"], "10115"),
];

const point = { lat: 52.52, lng: 13.405 };

describe("placeAddress", () => {
  it("fills every box of the form from the components and the location", () => {
    expect(placeAddress(berlin, point)).toEqual({
      addressLine1: "Hauptstraße 5",
      addressLine2: null,
      postalCode: "10115",
      district: "Mitte",
      city: "Berlin",
      country: "DE",
      latitude: 52.52,
      longitude: 13.405,
    });
  });

  it("puts the number first where the country writes it so", () => {
    const address = placeAddress(
      [
        part(["street_number"], "1600"),
        part(["route"], "Amphitheatre Parkway", "Amphitheatre Pkwy"),
        part(["locality", "political"], "Mountain View"),
        part(["country", "political"], "United States", "US"),
      ],
      point,
    );

    expect(address?.addressLine1).toBe("1600 Amphitheatre Parkway");
  });

  it("takes the street alone for a place with no street number", () => {
    const address = placeAddress(
      berlin.filter(({ types }) => !types.includes("street_number")),
      point,
    );

    expect(address?.addressLine1).toBe("Hauptstraße");
  });

  it("falls back to the premise when there is no street", () => {
    const address = placeAddress(
      [
        part(["premise"], "Tower 2"),
        part(["locality", "political"], "Dubai"),
        part(["country", "political"], "United Arab Emirates", "AE"),
      ],
      point,
    );

    expect(address?.addressLine1).toBe("Tower 2");
  });

  it("empties the parts the place lacks, so the previous address does not linger", () => {
    const address = placeAddress(
      [
        part(["route"], "Hauptstraße"),
        part(["locality", "political"], "Berlin"),
        part(["country", "political"], "Germany", "DE"),
      ],
      point,
    );

    expect(address).toMatchObject({ postalCode: "", district: "" });
  });

  it("reads a unit into the second line only when the place has one", () => {
    const address = placeAddress(
      [...berlin, part(["subpremise"], "Apt 4")],
      point,
    );

    expect(address?.addressLine2).toBe("Apt 4");
  });

  it("takes the postal town as the city where there is no locality", () => {
    const address = placeAddress(
      [
        part(["route"], "High Street"),
        part(["postal_town"], "Oxford"),
        part(["country", "political"], "United Kingdom", "GB"),
      ],
      point,
    );

    expect(address?.city).toBe("Oxford");
  });

  it("leaves the country to the form when the contract does not know the code", () => {
    const address = placeAddress(
      [
        part(["route"], "Rruga Nënë Tereza"),
        part(["locality", "political"], "Pristina"),
        part(["country", "political"], "Kosovo", "XK"),
      ],
      point,
    );

    expect(address?.country).toBeNull();
  });

  it("upper-cases a country code handed over in lower case", () => {
    const address = placeAddress(
      [part(["country", "political"], "Germany", "de")],
      point,
    );

    expect(address?.country).toBe("DE");
  });

  it("refuses a place with no location", () => {
    expect(placeAddress(berlin, null)).toBeNull();
  });
});

describe("sameCity", () => {
  it("ignores case and accents", () => {
    expect(sameCity("München", "munchen")).toBe(true);
    expect(sameCity(" Zürich ", "ZURICH")).toBe(true);
  });

  it("tells two names apart", () => {
    expect(sameCity("Munich", "München")).toBe(false);
  });
});
