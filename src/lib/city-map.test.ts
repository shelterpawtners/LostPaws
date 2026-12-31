import { describe, expect, it } from "vitest";
import shipped from "../../public/maps/royal-oak-addresses.json?raw";
import { locateAddress, parseStreet, type CityMapAddresses } from "./city-map";

const made: CityMapAddresses = {
  streets: {
    "N MAIN ST": [
      [
        [
          [100, 198, "48067"],
          [101, 199, "48067"],
        ],
        [0, 0, 0, 100],
      ],
    ],
    "S MAIN ST": [[[[100, 198, "48067"]], [500, 0, 500, 100]]],
  },
};
const at = (street: string, postal = "48067") =>
  locateAddress(made, { street, postal });

describe("parseStreet", () => {
  it("reads the number and a short street name", () => {
    expect(parseStreet("415 S. Washington Avenue, Suite 2")).toEqual({
      number: 415,
      street: "S WASHINGTON AVE",
    });
    expect(parseStreet("100 West Eleven Mile Road #4")).toEqual({
      number: 100,
      street: "W 11 MILE RD",
    });
    expect(parseStreet("PO Box 12")).toBeNull();
  });
});

describe("locateAddress", () => {
  it("places a number along its block", () => {
    expect(at("149 North Main Street")?.y).toBeCloseTo((48 / 98) * 100);
  });
  it("never chooses between two streets, and checks the ZIP code", () => {
    expect(at("150 Main St")).toBeNull();
    expect(at("151 Main St")).not.toBeNull();
    expect(at("149 N Main St", "48073")).toBeNull();
    expect(at("9000 N Main St")).toBeNull();
  });
  it("finds a real Royal Oak address in the shipped file, inside the map", () => {
    const data = JSON.parse(shipped) as CityMapAddresses;
    // Royal Oak City Hall, a public building.
    const point = locateAddress(data, {
      street: "203 South Troy Street",
      postal: "48067",
    });
    expect(point).not.toBeNull();
    expect(point!.x).toBeGreaterThan(0);
    expect(point!.y).toBeGreaterThan(0);
  });
});
