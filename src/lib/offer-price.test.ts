import { describe, expect, it } from "vitest";
import { deal, isExamplePrice } from "./offer-price";
import type { PublicBenefit } from "./structured-offer";

const benefit = (fields: Partial<PublicBenefit>) =>
  ({ ...fields }) as PublicBenefit;

describe("standard price and reward (607)", () => {
  it("works out what a Guardian pays in minor units", () => {
    expect(
      deal(4500, benefit({ kind: "percent_off", percent_bps: 1500 })),
    ).toEqual({ quantity: 1, standard: 4500, saves: 675, pays: 3825 });
    expect(
      deal(400, benefit({ kind: "amount_off", amount_minor: 500 })),
    ).toEqual({ quantity: 1, standard: 400, saves: 400, pays: 0 });
    expect(
      deal(800, benefit({ kind: "free_item", reward_quantity: 2 })),
    ).toEqual({ quantity: 2, standard: 1600, saves: 1600, pays: 0 });
    expect(
      deal(
        1000,
        benefit({
          kind: "buy_x_get_y",
          buy_quantity: 2,
          reward_quantity: 1,
          get_discount_bps: 5000,
        }),
      ),
    ).toEqual({ quantity: 3, standard: 3000, saves: 500, pays: 2500 });
    expect(deal(1000, null)).toBeNull();
  });

  it("calls anything wider than one item an example", () => {
    expect(isExamplePrice("items", 1, "percent_off")).toBe(false);
    expect(isExamplePrice("all", 0, "percent_off")).toBe(true);
    expect(isExamplePrice("items", 2, "amount_off")).toBe(true);
    expect(isExamplePrice("all", 0, "free_item")).toBe(false);
  });
});
