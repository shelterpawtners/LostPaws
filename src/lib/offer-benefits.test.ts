import { describe, expect, it } from "vitest";
import { benefitDescription } from "./offer-benefits";

describe("published offer benefits", () => {
  it.each([
    [{ kind: "percent_off", percent_bps: 1225 }, "12.25% off"],
    [
      { kind: "amount_off", amount_minor: 725, currency_code: "USD" },
      "$7.25 off",
    ],
    [
      { kind: "amount_off", amount_minor: 725, currency_code: "JPY" },
      "JPY 725 off",
    ],
    [
      { kind: "free_item", reward_quantity: 1, free_item_label: "Pet wash" },
      "Get 1 free item (Pet wash)",
    ],
    [
      {
        kind: "buy_x_get_y",
        buy_quantity: 2,
        reward_quantity: 3,
        get_discount_bps: 10000,
      },
      "Buy 2, get 3 free",
    ],
    [
      {
        kind: "buy_x_get_y",
        buy_quantity: 1,
        reward_quantity: 2,
        get_discount_bps: 7525,
        free_item_label: "Nail trim",
      },
      "Buy 1, get 2 at 75.25% off (Nail trim)",
    ],
  ])("formats %j", (benefit, expected) => {
    expect(benefitDescription(benefit)).toBe(expected);
  });

  it("never displays a price or quantity for an absent or invalid benefit", () => {
    expect(benefitDescription(null)).toBeNull();
    expect(
      benefitDescription({
        kind: "amount_off",
        amount_minor: 2.5,
        currency_code: "USD",
      }),
    ).toBeNull();
    expect(
      benefitDescription({
        kind: "buy_x_get_y",
        buy_quantity: 2,
        reward_quantity: 1,
        get_discount_bps: null,
      }),
    ).toBeNull();
  });
});
