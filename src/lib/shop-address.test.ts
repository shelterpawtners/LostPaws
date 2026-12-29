import { describe, expect, it } from "vitest";
import {
  addressErrors,
  directionsUrl,
  isConfirmedAddress,
  isInStore,
  shopPlace,
  type ShopLocation,
} from "./shop-address";

const main = {
  street: "215 S Main St",
  street2: null,
  city: "Royal Oak",
  state: "MI",
  postal: "48067",
};
const saved: ShopLocation = {
  id: "1",
  location_type: "physical",
  street_address_1: "215 S Main St",
  street_address_2: null,
  city: "Royal Oak",
  state_province: "MI",
  postal_code: "48067",
  is_primary: true,
  address_confirmed_at: "2026-12-31T12:00:00Z",
};

describe("shop addresses", () => {
  it("names the field to fix", () => {
    const form = { ...main, street2: "" };
    expect(addressErrors(form)).toEqual({});
    expect(addressErrors({ ...form, postal: "48067-1234" })).toEqual({});
    expect(
      Object.keys(
        addressErrors({
          street: " ",
          street2: "",
          city: "",
          state: "Michigan",
          postal: "4806",
        }),
      ),
    ).toEqual(["street", "city", "state", "postal"]);
  });

  it("counts an address only when it is complete and confirmed", () => {
    expect(isConfirmedAddress(saved)).toBe(true);
    expect(isConfirmedAddress({ ...saved, address_confirmed_at: null })).toBe(
      false,
    );
    expect(isConfirmedAddress({ ...saved, postal_code: " " })).toBe(false);
  });

  it("treats everything except online-only as in store", () => {
    expect(isInStore(["online"])).toBe(false);
    expect(isInStore(["all_organization_locations"])).toBe(true);
    expect(isInStore(null)).toBe(false);
  });

  it("shows a short place and a directions link", () => {
    expect(shopPlace([main, main])).toBe("Royal Oak, MI");
    expect(shopPlace([main, { ...main, city: "Ferndale" }])).toBe(
      "Royal Oak, MI + 1 more",
    );
    expect(shopPlace(undefined)).toBe("");
    expect(directionsUrl("Paws & Co", main)).toContain(
      "destination=Paws%20%26%20Co%2C%20215%20S%20Main%20St%2C%20Royal%20Oak%2C%20MI%2048067",
    );
  });
});
