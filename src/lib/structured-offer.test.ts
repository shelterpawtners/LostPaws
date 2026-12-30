import { describe, expect, it } from "vitest";
import { makeStructuredDraft, type OfferKind } from "./structured-offer-form";
import {
  benefitDescription,
  offerOperationFailure,
  toHundredths,
  type RewardForm,
} from "./structured-offer";

function makeForm(values: Record<string, string> = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    title: "A grooming offer",
    summary: "Save on grooming",
    terms: "Appointment required",
    redemption: "Show the offer",
    applicability: "online",
    endChoice: "open",
    standardPrice: "45.00",
    ...values,
  }))
    form.set(key, value);
  return form;
}

function draft(form: FormData, rewardForm: RewardForm, benefitKind: OfferKind) {
  return makeStructuredDraft({
    form,
    rewardForm,
    benefitKind,
    side: "pets",
    scopeKind: "all",
  });
}

describe("structured offer form", () => {
  it.each([
    ["5.01", 501],
    ["10.1", 1010],
    ["0.03", 3],
    ["1.001", null],
    ["3e2", null],
    ["-3", null],
    ["9999999999999999", null],
  ])("converts %s exactly", (text, expected) => {
    expect(toHundredths(text)).toBe(expected);
  });

  it("converts business giving amounts to integer cents without float rounding", () => {
    expect(toHundredths("0.29")).toBe(29);
    expect(toHundredths("10.1")).toBe(1010);
    expect(toHundredths("1.005")).toBeNull();
  });

  it("creates explicit greater-value amounts in USD minor units", () => {
    expect(
      draft(
        makeForm({ standardValue: "1.23", certifiedValue: "5.45" }),
        "greater_value",
        "amount_off",
      ),
    ).toMatchObject({
      draft: {
        benefits: {
          standard: {
            kind: "amount_off",
            amount_minor: 123,
            currency_code: "USD",
          },
          certified: {
            kind: "amount_off",
            amount_minor: 545,
            currency_code: "USD",
          },
        },
      },
    });
  });

  it("refuses an equal certified percentage", () => {
    expect(
      draft(
        makeForm({ standardValue: "10.25", certifiedValue: "10.25" }),
        "greater_value",
        "percent_off",
      ),
    ).toMatchObject({
      error: expect.stringContaining("greater certified value"),
    });
  });

  it("sends a single certified tier for a certified-only reward", () => {
    expect(
      draft(
        makeForm({ certifiedValue: "1", rewardLabel: "Nail trim" }),
        "certified_only",
        "free_item",
      ),
    ).toMatchObject({
      draft: {
        benefits: {
          standard: null,
          certified: {
            kind: "free_item",
            reward_quantity: 1,
            free_item_label: "Nail trim",
          },
        },
      },
    });
  });

  it("sends the same purchase, item and exact discount for both doubled tiers", () => {
    expect(
      draft(
        makeForm({
          standardValue: "2",
          buyQuantity: "3",
          rewardLabel: "Treat",
          rewardDiscount: "75.99",
        }),
        "doubled",
        "buy_x_get_y",
      ),
    ).toMatchObject({
      draft: {
        benefits: {
          standard: {
            kind: "buy_x_get_y",
            buy_quantity: 3,
            reward_quantity: 2,
            get_discount_bps: 7599,
            free_item_label: "Treat",
          },
          certified: {
            kind: "buy_x_get_y",
            buy_quantity: 3,
            reward_quantity: 4,
            get_discount_bps: 7599,
            free_item_label: "Treat",
          },
        },
      },
    });
    expect(
      draft(
        makeForm({
          standardValue: "2",
          certifiedValue: "3",
          rewardLabel: "Treat",
        }),
        "doubled",
        "free_item",
      ),
    ).toMatchObject({ error: expect.stringContaining("exactly twice") });
  });

  it("accepts a configurable certified-only purchase and explicitly clears empty limits", () => {
    expect(
      draft(
        makeForm({
          certifiedValue: "2",
          buyQuantity: "5",
          rewardDiscount: "100",
          per_guardian_limit: "4",
          availability_limit: "25",
        }),
        "certified_only",
        "buy_x_get_y",
      ),
    ).toMatchObject({
      draft: {
        per_guardian_limit: 4,
        per_pet_limit: null,
        availability_limit: 25,
        benefits: {
          standard: null,
          certified: {
            kind: "buy_x_get_y",
            buy_quantity: 5,
            reward_quantity: 2,
            get_discount_bps: 10000,
          },
        },
      },
    });
  });

  it.each(["0", "-1", "2.5", "100001"])(
    "refuses an invalid per-pet limit %s",
    (limit) => {
      expect(
        draft(
          makeForm({
            standardValue: "10",
            certifiedValue: "20",
            per_pet_limit: limit,
          }),
          "greater_value",
          "percent_off",
        ),
      ).toMatchObject({
        error: expect.stringContaining("Claims per pet must be a whole number"),
      });
    },
  );

  it("refuses a non-whole purchase and a doubled quantity outside the database range", () => {
    expect(
      draft(
        makeForm({
          certifiedValue: "1",
          buyQuantity: "2.5",
          rewardDiscount: "100",
        }),
        "certified_only",
        "buy_x_get_y",
      ),
    ).toMatchObject({ error: expect.stringContaining("purchase quantity") });
    expect(
      draft(
        makeForm({
          standardValue: "1073741824",
          buyQuantity: "2",
          rewardDiscount: "100",
        }),
        "doubled",
        "buy_x_get_y",
      ),
    ).toMatchObject({
      error: expect.stringContaining("doubled certified reward quantity"),
    });
  });

  it("requires an explicit expiration choice before preview and writes the two choices separately", () => {
    const values = { standardValue: "10", certifiedValue: "20" };
    expect(
      draft(
        makeForm({ ...values, endChoice: "" }),
        "greater_value",
        "percent_off",
      ),
    ).toMatchObject({
      error: "Choose an end date or No expiration.",
    });
    expect(
      draft(makeForm(values), "greater_value", "percent_off"),
    ).toMatchObject({
      draft: { open_ended: true, ends_at: null },
    });
    expect(
      draft(
        makeForm({ ...values, endChoice: "date", end: "2040-01-01T12:00" }),
        "greater_value",
        "percent_off",
      ),
    ).toMatchObject({
      draft: {
        open_ended: false,
        ends_at: new Date("2040-01-01T12:00").toISOString(),
      },
    });
  });

  it("rejects backwards dates and an insecure destination link", () => {
    const values = { standardValue: "10", certifiedValue: "20" };
    expect(
      draft(
        makeForm({
          ...values,
          endChoice: "date",
          start: "2040-01-02T12:00",
          end: "2040-01-01T12:00",
        }),
        "greater_value",
        "percent_off",
      ),
    ).toMatchObject({ error: expect.stringContaining("after the start date") });
    expect(
      draft(
        makeForm({ ...values, destination: "http://example.invalid" }),
        "greater_value",
        "percent_off",
      ),
    ).toMatchObject({ error: expect.stringContaining("https://") });
  });

  it("preserves the restored group confirmation and provides specific server blocker codes", () => {
    const form = makeForm({
      standardValue: "10",
      certifiedValue: "20",
      groupId: "group-id",
      reconnect: "on",
    });
    expect(
      makeStructuredDraft({
        form,
        rewardForm: "greater_value",
        benefitKind: "percent_off",
        side: "pets",
        scopeKind: "group",
      }),
    ).toMatchObject({
      draft: {
        scope: {
          kind: "group",
          group_id: "group-id",
          confirm_reconnection: true,
        },
      },
    });
    expect(
      offerOperationFailure({
        code: "23514",
        details: "scope_group_retired,scope_items_empty,private details",
      }).issues,
    ).toEqual(["scope_group_retired", "scope_items_empty"]);
    expect(offerOperationFailure({ code: "40001" }).stale).toBe(true);
  });

  it("formats value and eligibility text without inventing a standard benefit", () => {
    expect(benefitDescription(null)).toBe(
      "No benefit for this eligibility tier.",
    );
    expect(
      benefitDescription({
        kind: "amount_off",
        amount_minor: 501,
        currency_code: "USD",
        percent_bps: null,
        buy_quantity: null,
        reward_quantity: null,
        get_discount_bps: null,
        free_item_label: null,
      }),
    ).toBe("$5.01 off");
  });
});
