import { describe, expect, it } from "vitest";
import {
  cartCount,
  cartTotalMinor,
  parseCart,
  withLine,
  withQuantity,
  without,
  type CartLine,
} from "./store-cart";

const tee: CartLine = {
  productId: "p1",
  slug: "tee",
  name: "Tee",
  priceMinor: 2400,
  quantity: 1,
  size: "M",
};

describe("store cart", () => {
  it("adds the same item and size together, and caps at 20", () => {
    const lines = withLine(withLine([], tee), { ...tee, quantity: 30 });
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(20);
  });

  it("keeps sizes apart, and totals in minor units", () => {
    const lines = withLine(withLine([], tee), { ...tee, size: "L" });
    expect(cartCount(lines)).toBe(2);
    expect(cartTotalMinor(withQuantity(lines, tee, 3))).toBe(9600);
    expect(without(lines, tee)).toEqual([{ ...tee, size: "L" }]);
  });

  it("ignores a damaged saved cart", () => {
    expect(parseCart("{oops")).toEqual([]);
    expect(parseCart('[{"productId":1}]')).toEqual([]);
  });
});
