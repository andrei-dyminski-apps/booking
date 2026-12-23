import { describe, expect, it } from "vitest";
import { crowdedPrices } from "./crowded-prices";

const at = (id: string, x: number, y: number, price = "$93.00") => ({
  id,
  price,
  x,
  y,
});

describe("crowdedPrices", () => {
  it("leaves prices that stand clear of each other alone", () => {
    const prices = [at("a", 0, 0), at("beside", 66, 0), at("below", 0, 26)];

    expect([...crowdedPrices(prices)]).toEqual([]);
  });

  it("keeps the first of two that overlap, whichever stands higher", () => {
    expect([...crowdedPrices([at("a", 0, 0), at("b", 20, 10)])]).toEqual(["b"]);
    expect([...crowdedPrices([at("b", 20, 10), at("a", 0, 0)])]).toEqual(["a"]);
  });

  it("does not let a crowded price crowd out another", () => {
    const prices = [at("a", 0, 0), at("b", 50, 0), at("c", 100, 0)];

    expect([...crowdedPrices(prices)]).toEqual(["b"]);
  });

  it("gives a longer price more room", () => {
    const prices = [at("a", 0, 0), at("b", 70, 0, "$1,250.00")];

    expect([...crowdedPrices(prices)]).toEqual(["b"]);
  });
});
