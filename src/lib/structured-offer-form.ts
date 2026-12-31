import {
  applicabilityNames,
  localOfferDate,
  toHundredths,
  type DraftPreview,
  type PublicBenefit,
  type RewardForm,
  type StructuredBenefit,
  type StructuredDraft,
  type StructuredScope,
} from "./structured-offer";
import { readClaimLimits } from "./offer-claim-limits";
import type { MarketSide } from "./business-catalog";
import { maximumPriceMinor } from "./offer-price";

/** Most shops redeem at the counter; online-only is a choice they make. */
export const defaultApplicability = "all_organization_locations";
export const defaultCurrency = "USD";
export type OfferKind = StructuredBenefit["kind"];
export const rewardKinds: Record<RewardForm, readonly OfferKind[]> = {
  greater_value: ["percent_off", "amount_off"],
  doubled: ["free_item", "buy_x_get_y"],
  certified_only: ["percent_off", "amount_off", "free_item", "buy_x_get_y"],
};
export const rewardKindNames: Record<OfferKind, string> = {
  percent_off: "Percentage off",
  amount_off: "Amount off",
  free_item: "Free item",
  buy_x_get_y: "Buy X, get a reward",
};

type DraftInput = {
  form: FormData;
  side: MarketSide;
  scopeKind: StructuredScope["kind"];
  rewardForm: RewardForm | "";
  benefitKind: OfferKind | "";
  partial?: boolean;
  initial?: StructuredDraft;
};
type DraftResult = { draft: StructuredDraft } | { error: string };

function text(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

function formDate(value: string, initial: string | null | undefined) {
  if (!value) return null;
  if (initial && localOfferDate(initial) === value) return initial;
  const parsed = new Date(value);
  if (
    Number.isNaN(parsed.getTime()) ||
    localOfferDate(parsed.toISOString()) !== value
  ) {
    throw new Error("Enter a valid date and time in your local time zone.");
  }
  return parsed.toISOString();
}

function formScope(
  kind: StructuredScope["kind"],
  form: FormData,
): StructuredScope {
  if (kind === "all") return { kind };
  if (kind === "group") {
    const groupId = text(form, "groupId");
    if (!groupId) throw new Error("Choose an active group.");
    return form.has("reconnect")
      ? { kind, group_id: groupId, confirm_reconnection: true }
      : { kind, group_id: groupId };
  }
  const itemIds = form.getAll("itemIds").map(String);
  if (!itemIds.length) throw new Error("Choose at least one active item.");
  return { kind, item_ids: itemIds };
}

function wholeQuantity(value: string, label = "reward quantity") {
  const quantity = /^\d+$/.test(value) ? Number(value) : NaN;
  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 2_147_483_647
  ) {
    throw new Error(`Enter a positive whole number for the ${label}.`);
  }
  return quantity;
}

function numericBenefit(
  kind: "percent_off" | "amount_off",
  value: number,
): StructuredBenefit {
  return kind === "percent_off"
    ? { kind, percent_bps: value }
    : { kind, amount_minor: value, currency_code: defaultCurrency };
}

function formBenefits(
  form: FormData,
  rewardForm: RewardForm,
  kind: OfferKind,
): NonNullable<StructuredDraft["benefits"]> {
  if (!rewardKinds[rewardForm].includes(kind))
    throw new Error("Choose a supported benefit type.");
  const certifiedText = text(form, "certifiedValue");
  const standardText = text(form, "standardValue");
  if (kind === "percent_off" || kind === "amount_off") {
    if (rewardForm === "certified_only") {
      const value = toHundredths(certifiedText);
      if (!value || (kind === "percent_off" && value > 10_000)) {
        throw new Error(
          "Enter a value above 0 for shelter pet Guardians. Percentages can’t exceed 100%.",
        );
      }
      return { standard: null, certified: numericBenefit(kind, value) };
    }
    const standard = toHundredths(standardText);
    const certified = toHundredths(certifiedText);
    if (
      !standard ||
      !certified ||
      (kind === "percent_off" && certified > 10_000) ||
      certified < standard * 2
    ) {
      throw new Error(
        "Enter a discount for everyone else, and at least double it for shelter pet Guardians. Percentages can’t exceed 100%.",
      );
    }
    return {
      standard: numericBenefit(kind, standard),
      certified: numericBenefit(kind, certified),
    };
  }

  const standard =
    rewardForm === "certified_only" ? null : wholeQuantity(standardText);
  const certified =
    kind === "buy_x_get_y" && standard !== null
      ? wholeQuantity(String(standard * 2), "doubled certified reward quantity")
      : wholeQuantity(certifiedText);
  if (standard !== null && certified !== standard * 2) {
    throw new Error(
      "Enter a certified quantity that is exactly twice the standard quantity.",
    );
  }
  const rewardItem = text(form, "rewardItem");
  const rewardLabel = text(form, "rewardLabel");
  const item = rewardItem
    ? { free_item_id: rewardItem }
    : rewardLabel
      ? { free_item_label: rewardLabel }
      : {};
  if (kind === "free_item" && !rewardItem && !rewardLabel)
    throw new Error("Choose a reward item or enter its name.");
  const discount = toHundredths(text(form, "rewardDiscount"));
  if (kind === "buy_x_get_y" && (!discount || discount > 10_000)) {
    throw new Error("Enter a reward discount above 0% and up to 100%.");
  }
  const buyQuantity =
    kind === "buy_x_get_y"
      ? wholeQuantity(text(form, "buyQuantity"), "purchase quantity")
      : 0;
  const tier = (reward_quantity: number): StructuredBenefit =>
    kind === "free_item"
      ? { kind, reward_quantity, ...item }
      : {
          kind,
          buy_quantity: buyQuantity,
          reward_quantity,
          get_discount_bps: discount ?? 0,
          ...item,
        };
  return {
    standard: standard === null ? null : tier(standard),
    certified: tier(certified),
  };
}

const priceProblem =
  "Enter the standard price from $0.01 to $1,000,000, for example 45.00.";

function formPrice(form: FormData) {
  const price = toHundredths(text(form, "standardPrice"));
  return price && price <= maximumPriceMinor ? price : undefined;
}

export function makeStructuredDraft({
  form,
  side,
  scopeKind,
  rewardForm,
  benefitKind,
  initial,
  partial = false,
}: DraftInput): DraftResult {
  try {
    const title = text(form, "title");
    const summary = text(form, "summary");
    const terms = text(form, "terms");
    const redemption = text(form, "redemption");
    if (
      !partial &&
      (!title || !summary || !terms || (side === "pets" && !redemption))
    ) {
      throw new Error(
        "Enter the title, summary, merchant terms and any required redemption instructions.",
      );
    }
    const price = formPrice(form);
    if (!partial && !price) throw new Error(priceProblem);
    const endChoice = text(form, "endChoice");
    const start = formDate(text(form, "start"), initial?.starts_at);
    const end =
      endChoice === "date"
        ? formDate(text(form, "end"), initial?.ends_at)
        : null;
    if (!partial && endChoice !== "open" && !end)
      throw new Error("Choose an end date or No expiration.");
    if (start && end && Date.parse(end) <= Date.parse(start))
      throw new Error("The end date must be after the start date.");
    const url = text(form, "destination");
    if (url && !/^https:\/\/[^\s]+$/i.test(url))
      throw new Error("Enter a destination link beginning with https://.");
    const applicability = text(form, "applicability");
    if (!Object.hasOwn(applicabilityNames, applicability))
      throw new Error("Choose where the offer applies.");
    const previousBenefit = initial?.benefits?.certified;
    if (
      benefitKind === "amount_off" &&
      previousBenefit?.kind === "amount_off" &&
      previousBenefit.currency_code !== defaultCurrency
    ) {
      throw new Error(
        `Editing amount-off benefits in ${previousBenefit.currency_code} isn’t available in this builder.`,
      );
    }

    let scope: StructuredScope | undefined;
    let benefits: StructuredDraft["benefits"];
    if (
      !partial ||
      scopeKind === "all" ||
      (scopeKind === "group"
        ? form.get("groupId")
        : form.getAll("itemIds").length)
    ) {
      scope = formScope(scopeKind, form);
    }
    if (!partial && (!rewardForm || !benefitKind))
      throw new Error("Choose a reward form and benefit type.");
    if (rewardForm && benefitKind) {
      try {
        benefits = formBenefits(form, rewardForm, benefitKind);
      } catch (error) {
        if (!partial) throw error;
      }
    }

    return {
      draft: {
        title,
        summary,
        terms,
        redemption_instructions: redemption || null,
        details: text(form, "details") || null,
        disclosure: text(form, "disclosure") || null,
        starts_at: start,
        ends_at: end,
        open_ended: endChoice === "open",
        destination_url: url || null,
        ...(form.has("eventId")
          ? { event_id: text(form, "eventId") || null }
          : {}),
        applicability: applicability as keyof typeof applicabilityNames,
        ...(price ? { standard_price_minor: price } : {}),
        ...readClaimLimits(form),
        ...(scope ? { scope } : {}),
        ...(rewardForm && (benefits || !initial?.benefits)
          ? { reward_form: rewardForm }
          : {}),
        ...(benefits ? { benefits } : {}),
      },
    };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Check the offer details.",
    };
  }
}

export function benefitInputValue(
  benefit: StructuredBenefit | null | undefined,
) {
  if (!benefit) return "";
  if (benefit.kind === "percent_off") return String(benefit.percent_bps / 100);
  if (benefit.kind === "amount_off") return String(benefit.amount_minor / 100);
  return String(benefit.reward_quantity);
}

/* ------------------------------------------------------------------------
 * Reward builder (issue 581): six steps over the same draft, RPCs and checks.
 * ---------------------------------------------------------------------- */

export const builderSteps = [
  { id: "who", label: "Who it’s for" },
  { id: "reward", label: "The reward" },
  { id: "when", label: "When and where" },
  { id: "use", label: "How to use it" },
  { id: "give", label: "Shelter donation" },
  { id: "review", label: "Review and publish" },
] as const;
export type BuilderStep = (typeof builderSteps)[number]["id"];

/** The reward shape a Partner picks first; each maps to one benefit kind. */
export const rewardShapes: Record<OfferKind, { label: string; hint: string }> =
  {
    percent_off: { label: "% off", hint: "A percentage off the price" },
    amount_off: { label: "$ off", hint: "A dollar amount off the price" },
    free_item: { label: "A free item", hint: "Something given at no cost" },
    buy_x_get_y: {
      label: "Bundle deal",
      hint: "Buy a number, get a reward",
    },
  };
export const rewardShapeOrder: readonly OfferKind[] = [
  "percent_off",
  "amount_off",
  "free_item",
  "buy_x_get_y",
];

export function isDiscount(kind: OfferKind | "") {
  return kind === "percent_off" || kind === "amount_off";
}

/**
 * The "everyone else" choice after the reward shape changes. A discount starts
 * with a smaller reward; "No offer" stays only between the two discount shapes
 * or where the Partner carries it to a free item or bundle.
 */
export function nextRewardForm(
  kind: OfferKind,
  previousKind: OfferKind | "",
  reward: RewardForm | "",
): RewardForm | "" {
  if (isDiscount(kind))
    return isDiscount(previousKind) && reward === "certified_only"
      ? reward
      : "greater_value";
  return reward === "greater_value" ? "" : reward;
}

export type ClaimLimitChoice = "once" | "pet" | "unlimited" | "custom";
/** Owner decision 2026-12-15 (issue 581): once per Guardian unless changed. */
export const defaultClaimLimitChoice: ClaimLimitChoice = "once";

export function claimLimitChoice(
  draft: StructuredDraft | undefined,
): ClaimLimitChoice {
  if (!draft) return defaultClaimLimitChoice;
  const guardian = draft.per_guardian_limit ?? null;
  const pet = draft.per_pet_limit ?? null;
  const total = draft.availability_limit ?? null;
  if (guardian === null && pet === null && total === null) return "unlimited";
  if (guardian === 1 && pet === null && total === null) return "once";
  if (guardian === null && pet === 1 && total === null) return "pet";
  return "custom";
}

/** The hidden limit values a preset choice saves. Custom uses its own inputs. */
export function presetClaimLimits(
  choice: Exclude<ClaimLimitChoice, "custom">,
): Partial<Record<"per_guardian_limit" | "per_pet_limit", string>> {
  if (choice === "once") return { per_guardian_limit: "1" };
  if (choice === "pet") return { per_pet_limit: "1" };
  return {};
}

type StepInput = Omit<DraftInput, "side" | "partial"> & {
  side: MarketSide | "";
};

/** The first problem that should stop Continue on a step, or undefined. */
export function stepProblem(
  step: BuilderStep,
  { form, side, scopeKind, rewardForm, benefitKind, initial }: StepInput,
): string | undefined {
  try {
    if (step === "who") {
      if (!side) return "Choose what this reward is for.";
      formScope(scopeKind, form);
      return;
    }
    if (step === "reward") {
      if (!benefitKind) return "Choose what people get.";
      if (!rewardForm) return "Choose what everyone else gets.";
      const { certified } = formBenefits(form, rewardForm, benefitKind);
      const price = formPrice(form);
      if (!price) return priceProblem;
      if (certified?.kind === "amount_off" && certified.amount_minor > price)
        return "The discount is more than the standard price.";
      if (!text(form, "title")) return "Enter an offer title.";
      if (!text(form, "summary")) return "Enter an offer summary.";
      return;
    }
    if (step === "when") {
      const startChoice = text(form, "startChoice");
      if (startChoice === "date" && !text(form, "start"))
        return "Enter the start date and time, or choose When I publish.";
      const endChoice = text(form, "endChoice");
      if (!endChoice) return "Choose an end date or No expiration.";
      if (endChoice === "date" && !text(form, "end"))
        return "Enter the end date and time, or choose No expiration.";
      const start = formDate(text(form, "start"), initial?.starts_at);
      const end =
        endChoice === "date"
          ? formDate(text(form, "end"), initial?.ends_at)
          : null;
      if (start && end && Date.parse(end) <= Date.parse(start))
        return "The end date must be after the start date.";
      if (!Object.hasOwn(applicabilityNames, text(form, "applicability")))
        return "Choose where the offer applies.";
      return;
    }
    if (step === "use") {
      if (side === "pets" && !text(form, "redemption"))
        return "Explain how shelter pet Guardians use this reward.";
      if (!text(form, "terms")) return "Enter the merchant terms.";
      return;
    }
    if (step === "review") {
      const url = text(form, "destination");
      if (url && !/^https:\/\/[^\s]+$/i.test(url))
        return "Enter a destination link beginning with https://.";
      readClaimLimits(form);
    }
  } catch (error) {
    return error instanceof Error ? error.message : "Check this step.";
  }
}

function money(minor: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: defaultCurrency,
  }).format(minor / 100);
}

export function suggestOfferTitle(
  form: FormData,
  rewardForm: RewardForm | "",
  kind: OfferKind | "",
  initial?: StructuredDraft,
) {
  if (!rewardForm || !kind || text(form, "title")) return;
  const previous = initial?.benefits?.certified;
  if (
    kind === "amount_off" &&
    previous?.kind === "amount_off" &&
    previous.currency_code !== defaultCurrency
  ) {
    return;
  }
  let certified: StructuredBenefit | null;
  try {
    ({ certified } = formBenefits(form, rewardForm, kind));
  } catch {
    return;
  }
  if (!certified) return;
  switch (certified.kind) {
    case "percent_off":
      return `${certified.percent_bps / 100}% off for shelter pet Guardians`;
    case "amount_off":
      return `${money(certified.amount_minor)} off for shelter pet Guardians`;
    case "free_item":
      return "A free item for shelter pet Guardians";
    case "buy_x_get_y":
      return "Bundle reward for shelter pet Guardians";
  }
}

export function suggestMerchantTerms(form: FormData): string[] {
  let limits: ReturnType<typeof readClaimLimits>;
  try {
    limits = readClaimLimits(form);
  } catch {
    return [];
  }
  const terms = text(form, "terms");
  const suggestions: string[] = [];
  for (const [count, scope] of [
    [limits.per_guardian_limit, "per Guardian"],
    [limits.per_pet_limit, "per pet"],
    [limits.availability_limit, "in total"],
  ] as const) {
    if (count === 1) suggestions.push(`Limit of 1 claim ${scope}.`);
    if (count && count > 1)
      suggestions.push(
        `Limit of ${count.toLocaleString("en-US")} claims ${scope}.`,
      );
  }
  const applicability = text(form, "applicability");
  if (applicability === "online") suggestions.push("Valid online.");
  if (applicability === "all_organization_locations")
    suggestions.push("Valid at all business locations.");
  return suggestions.filter((suggestion) => !terms.includes(suggestion));
}

/** The smallest shelter pet reward beside what everyone else gets (D-059 row 22). */
export function doubleRewardHint(kind: OfferKind | "", standardText: string) {
  const rule = "Their discount must be at least double everyone else’s";
  const standard = toHundredths(standardText);
  if (!isDiscount(kind) || !standard) return `${rule}.`;
  if (kind === "percent_off" && standard > 5_000)
    return `${rule}, so everyone else can get 50% at most.`;
  return `${rule}: ${kind === "percent_off" ? `${(standard * 2) / 100}%` : money(standard * 2)} or more here.`;
}

/**
 * A worked example that turns the two values into what each person pays.
 * Returns undefined until both values are valid and the Guardian's is bigger.
 */
export function workedExample(
  kind: OfferKind | "",
  standardText: string,
  certifiedText: string,
) {
  if (kind !== "percent_off" && kind !== "amount_off") return;
  const standard = toHundredths(standardText);
  const certified = toHundredths(certifiedText);
  if (!standard || !certified || certified <= standard) return;
  if (kind === "percent_off" && certified > 10_000) return;
  // A $60 example, or a larger round price when the discount is bigger.
  const price =
    kind === "amount_off" && certified >= 6_000
      ? Math.ceil((certified * 2) / 1_000) * 1_000
      : 6_000;
  const pays = (value: number) =>
    kind === "percent_off"
      ? price - Math.round((price * value) / 10_000)
      : price - value;
  return `For example, on a ${money(price)} purchase a shelter pet Guardian pays ${money(pays(certified))} and everyone else pays ${money(pays(standard))}.`;
}

function publicBenefit(
  benefit: StructuredBenefit | null | undefined,
  itemNames: Map<string, string>,
): PublicBenefit | null {
  if (!benefit) return null;
  return {
    kind: benefit.kind,
    percent_bps: "percent_bps" in benefit ? benefit.percent_bps : null,
    amount_minor: "amount_minor" in benefit ? benefit.amount_minor : null,
    currency_code: "currency_code" in benefit ? benefit.currency_code : null,
    buy_quantity: "buy_quantity" in benefit ? benefit.buy_quantity : null,
    reward_quantity:
      "reward_quantity" in benefit ? benefit.reward_quantity : null,
    get_discount_bps:
      "get_discount_bps" in benefit ? benefit.get_discount_bps : null,
    free_item_label:
      "free_item_id" in benefit && benefit.free_item_id
        ? (itemNames.get(benefit.free_item_id) ?? null)
        : "free_item_label" in benefit
          ? (benefit.free_item_label ?? null)
          : null,
  };
}

/**
 * The live card shown beside the builder while a Partner works. It is built
 * in the browser from the same partial draft the next Continue would save;
 * the Review step always shows the server's own preview instead.
 */
export function livePreview({
  input,
  organizationId,
  businessName,
  versionId,
  versionNumber,
  items,
  groupName,
  eventTitle,
}: {
  input: Omit<DraftInput, "partial">;
  organizationId: string;
  businessName: string;
  versionId?: string;
  versionNumber: number;
  items: { id: string; display_name: string }[];
  groupName?: string;
  eventTitle?: string;
}): DraftPreview | undefined {
  const result = makeStructuredDraft({ ...input, partial: true });
  if ("error" in result) return;
  const { draft } = result;
  const names = new Map(items.map((item) => [item.id, item.display_name]));
  const scope = draft.scope;
  return {
    ready: false,
    issues: [],
    offer: {
      offer_id: "",
      offer_version_id: versionId ?? "",
      version_number: versionNumber,
      organization_id: organizationId,
      business_name: businessName,
      market_side: input.side,
      title: draft.title || "Untitled offer",
      summary: draft.summary || null,
      details: draft.details ?? null,
      terms: draft.terms || null,
      redemption_instructions: draft.redemption_instructions ?? null,
      disclosure: draft.disclosure ?? null,
      destination_url: draft.destination_url ?? null,
      event_title: draft.event_id ? (eventTitle ?? null) : null,
      image_path: null,
      applicability: draft.applicability ? [draft.applicability] : [],
      starts_at: draft.starts_at ?? null,
      ends_at: draft.ends_at ?? null,
      open_ended: draft.open_ended,
      standard_price_minor: draft.standard_price_minor ?? null,
      published_at: null,
      scope_kind: scope?.kind ?? null,
      scope_group_name: scope?.kind === "group" ? (groupName ?? null) : null,
      scope_item_names:
        scope?.kind === "items"
          ? scope.item_ids.flatMap((id) => names.get(id) ?? [])
          : [],
      reward_form: draft.reward_form ?? null,
      standard_benefit: publicBenefit(draft.benefits?.standard, names),
      certified_benefit: publicBenefit(draft.benefits?.certified, names),
      per_guardian_limit: draft.per_guardian_limit ?? null,
      per_pet_limit: draft.per_pet_limit ?? null,
      availability_limit: draft.availability_limit ?? null,
    },
  };
}
