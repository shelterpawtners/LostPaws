import { appliedClaimLimits } from "./offer-claim-limits";
import { describe, expect, it } from "vitest";
import {
  claimLimitChoice,
  livePreview,
  makeStructuredDraft,
  nextRewardForm,
  presetClaimLimits,
  stepProblem,
  suggestMerchantTerms,
  suggestOfferTitle,
  workedExample,
} from "./structured-offer-form";
import type { MarketSide } from "./business-catalog";

function form(values: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values))
    for (const item of [value].flat()) data.append(key, item);
  return data;
}

const base = {
  side: "pets" as MarketSide | "",
  scopeKind: "all" as const,
  rewardForm: "greater_value" as const,
  benefitKind: "percent_off" as const,
};

it("suggests titles from valid offers and leaves a typed title in place", () => {
  const values = { standardValue: "10", certifiedValue: "20.5" };
  const { rewardForm } = base;
  expect(suggestOfferTitle(form(values), rewardForm, "percent_off")).toBe(
    "20.5% off for shelter pet Guardians",
  );
  expect(suggestOfferTitle(form(values), rewardForm, "amount_off")).toBe(
    "$20.50 off for shelter pet Guardians",
  );
  expect(
    suggestOfferTitle(
      form({ ...values, title: "Bath deal" }),
      rewardForm,
      "percent_off",
    ),
  ).toBeUndefined();
  expect(
    suggestOfferTitle(
      form({ ...values, standardValue: "30" }),
      rewardForm,
      "percent_off",
    ),
  ).toBeUndefined();
  expect(
    suggestOfferTitle(
      form({ certifiedValue: "1", rewardLabel: "Brush" }),
      "certified_only",
      "free_item",
    ),
  ).toBe("A free item for shelter pet Guardians");
});

it("suggests only applicable limits and locations that are missing from the terms", () => {
  expect(
    suggestMerchantTerms(
      form({
        terms: "Limit of 1 claim per Guardian. Appointment required.",
        per_guardian_limit: "1",
        per_pet_limit: "2",
        availability_limit: "3000",
        applicability: "online",
      }),
    ),
  ).toEqual([
    "Limit of 2 claims per pet.",
    "Limit of 3,000 claims in total.",
    "Valid online.",
  ]);
  expect(
    suggestMerchantTerms(
      form({ per_guardian_limit: "-1", applicability: "online" }),
    ),
  ).toEqual([]);
  expect(suggestMerchantTerms(form({ applicability: "national" }))).toEqual([]);
});

describe("stepProblem", () => {
  it("needs a side and a complete scope on step 1", () => {
    expect(stepProblem("who", { ...base, side: "", form: form({}) })).toBe(
      "Choose what this reward is for.",
    );
    expect(
      stepProblem("who", { ...base, scopeKind: "items", form: form({}) }),
    ).toBe("Choose at least one active item.");
    expect(stepProblem("who", { ...base, form: form({}) })).toBeUndefined();
  });

  it("checks the reward values, title and summary on step 2", () => {
    expect(
      stepProblem("reward", { ...base, benefitKind: "", form: form({}) }),
    ).toBe("Choose what people get.");
    expect(
      stepProblem("reward", {
        ...base,
        benefitKind: "free_item",
        rewardForm: "",
        form: form({}),
      }),
    ).toBe("Choose what everyone else gets.");
    // The shelter pet Guardian value must be bigger.
    expect(
      stepProblem("reward", {
        ...base,
        form: form({ standardValue: "20", certifiedValue: "10" }),
      }),
    ).toMatch(/greater certified value/);
    const values = {
      standardValue: "10",
      certifiedValue: "20",
      standardPrice: "45",
    };
    expect(stepProblem("reward", { ...base, form: form(values) })).toBe(
      "Enter an offer title.",
    );
    expect(
      stepProblem("reward", {
        ...base,
        form: form({ ...values, title: "Groom", summary: "Save" }),
      }),
    ).toBeUndefined();
  });

  it("needs an end choice and a later end on step 3", () => {
    const where = { applicability: "online" };
    expect(stepProblem("when", { ...base, form: form(where) })).toBe(
      "Choose an end date or No expiration.",
    );
    expect(
      stepProblem("when", {
        ...base,
        form: form({ ...where, endChoice: "date" }),
      }),
    ).toMatch(/Enter the end date/);
    expect(
      stepProblem("when", {
        ...base,
        form: form({
          ...where,
          startChoice: "date",
          start: "2099-07-02T09:00",
          endChoice: "date",
          end: "2099-07-01T09:00",
        }),
      }),
    ).toBe("The end date must be after the start date.");
    expect(
      stepProblem("when", {
        ...base,
        form: form({ ...where, endChoice: "open" }),
      }),
    ).toBeUndefined();
  });

  it("needs redemption on Pets and merchant terms on step 4", () => {
    expect(stepProblem("use", { ...base, form: form({ terms: "T" }) })).toMatch(
      /Explain how shelter pet Guardians use/,
    );
    expect(
      stepProblem("use", {
        ...base,
        form: form({ terms: "T", redemption: "Show code" }),
      }),
    ).toBeUndefined();
  });

  it("validates advanced fields on Review", () => {
    expect(
      stepProblem("review", {
        ...base,
        side: "people",
        form: form({ terms: "T", per_pet_limit: "1.5" }),
      }),
    ).toMatch(/Claims per pet must be a whole number/);
    expect(
      stepProblem("review", {
        ...base,
        form: form({ destination: "http://example.com" }),
      }),
    ).toBe("Enter a destination link beginning with https://.");
  });
});

describe("claim limit choice", () => {
  it("defaults to once and reads saved limits back", () => {
    expect(claimLimitChoice(undefined)).toBe("once");
    expect(claimLimitChoice({ per_guardian_limit: 1 })).toBe("once");
    expect(claimLimitChoice({ per_pet_limit: 1 })).toBe("pet");
    expect(claimLimitChoice({})).toBe("unlimited");
    expect(
      claimLimitChoice({ per_guardian_limit: 2, availability_limit: 20 }),
    ).toBe("custom");
  });

  it("opens a per-pet limit on a People offer as the account limit", () => {
    const saved = { per_pet_limit: 1, availability_limit: null };
    expect(claimLimitChoice(appliedClaimLimits(saved, "people"))).toBe("once");
    expect(claimLimitChoice(appliedClaimLimits(saved, "pets"))).toBe("pet");
  });

  it("saves each preset as the existing limit fields", () => {
    expect(presetClaimLimits("once")).toEqual({ per_guardian_limit: "1" });
    expect(presetClaimLimits("pet")).toEqual({ per_pet_limit: "1" });
    expect(presetClaimLimits("unlimited")).toEqual({});
  });
});

describe("workedExample", () => {
  it("says what each person pays on a $60 purchase", () => {
    expect(workedExample("percent_off", "10", "20")).toBe(
      "For example, on a $60.00 purchase a shelter pet Guardian pays $48.00 and everyone else pays $54.00.",
    );
    expect(workedExample("amount_off", "5", "10")).toMatch(
      /pays \$50\.00 and everyone else pays \$55\.00/,
    );
  });

  it("uses a bigger example price for a large amount off", () => {
    expect(workedExample("amount_off", "50", "75")).toMatch(
      /on a \$150\.00 purchase a shelter pet Guardian pays \$75\.00/,
    );
  });

  it("stays quiet until the values are valid", () => {
    expect(workedExample("percent_off", "20", "10")).toBeUndefined();
    expect(workedExample("free_item", "1", "2")).toBeUndefined();
    expect(workedExample("percent_off", "", "20")).toBeUndefined();
  });
});

describe("livePreview", () => {
  it("builds the Guardian card from the unsaved draft", () => {
    const preview = livePreview({
      input: {
        ...base,
        side: "pets",
        scopeKind: "items",
        form: form({
          title: "Groom",
          standardValue: "10",
          certifiedValue: "20",
          itemIds: ["bath"],
          applicability: "online",
          per_guardian_limit: "1",
        }),
      },
      organizationId: "org",
      businessName: "Fern Pet Care",
      versionNumber: 1,
      items: [{ id: "bath", display_name: "Dog bath" }],
    });
    expect(preview?.offer).toMatchObject({
      business_name: "Fern Pet Care",
      title: "Groom",
      scope_item_names: ["Dog bath"],
      per_guardian_limit: 1,
      certified_benefit: { kind: "percent_off", percent_bps: 2000 },
      standard_benefit: { kind: "percent_off", percent_bps: 1000 },
    });
  });
});

describe("certified-only discounts (issue 582)", () => {
  const only = (kind: "percent_off" | "amount_off", certifiedValue: string) =>
    makeStructuredDraft({
      form: form({
        title: "T",
        summary: "S",
        terms: "T",
        redemption: "R",
        applicability: "online",
        endChoice: "open",
        certifiedValue,
        standardPrice: "45.00",
        // A value left over from the smaller-reward choice is never saved.
        standardValue: "10",
      }),
      side: "pets",
      scopeKind: "all",
      rewardForm: "certified_only",
      benefitKind: kind,
    });

  it("saves a percent or dollar discount with no standard benefit", () => {
    expect(only("percent_off", "100")).toMatchObject({
      draft: {
        reward_form: "certified_only",
        benefits: {
          standard: null,
          certified: { kind: "percent_off", percent_bps: 10000 },
        },
      },
    });
    expect(only("amount_off", "0.01")).toMatchObject({
      draft: {
        benefits: {
          standard: null,
          certified: {
            kind: "amount_off",
            amount_minor: 1,
            currency_code: "USD",
          },
        },
      },
    });
  });

  it("refuses values the server would refuse", () => {
    for (const result of [
      only("percent_off", "0"),
      only("percent_off", "100.01"),
      only("percent_off", ""),
      only("amount_off", "0"),
    ])
      expect(result).toEqual({
        error:
          "Enter a value above 0 for shelter pet Guardians. Percentages can’t exceed 100%.",
      });
  });

  it("keeps a smaller reward as the default and never changes it silently", () => {
    expect(nextRewardForm("percent_off", "", "")).toBe("greater_value");
    expect(nextRewardForm("amount_off", "free_item", "certified_only")).toBe(
      "greater_value",
    );
    expect(nextRewardForm("amount_off", "percent_off", "certified_only")).toBe(
      "certified_only",
    );
    expect(nextRewardForm("free_item", "percent_off", "greater_value")).toBe(
      "",
    );
    expect(nextRewardForm("free_item", "percent_off", "certified_only")).toBe(
      "certified_only",
    );
    expect(nextRewardForm("buy_x_get_y", "free_item", "doubled")).toBe(
      "doubled",
    );
  });
});
