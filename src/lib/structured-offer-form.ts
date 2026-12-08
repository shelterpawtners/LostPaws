import {
  applicabilityNames,
  localOfferDate,
  toHundredths,
  type RewardForm,
  type StructuredBenefit,
  type StructuredDraft,
  type StructuredScope,
} from "./structured-offer";
import { readClaimLimits } from "./offer-claim-limits";
import type { MarketSide } from "./business-catalog";

export const defaultApplicability = "online";
export const defaultCurrency = "USD";
export type OfferKind = StructuredBenefit["kind"];
export const rewardKinds: Record<RewardForm, readonly OfferKind[]> = {
  greater_value: ["percent_off", "amount_off"],
  doubled: ["free_item", "buy_x_get_y"],
  certified_only: ["free_item", "buy_x_get_y"],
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
    const standard = toHundredths(standardText);
    const certified = toHundredths(certifiedText);
    if (
      !standard ||
      !certified ||
      (kind === "percent_off" && certified > 10_000) ||
      certified <= standard
    ) {
      throw new Error(
        "Enter a positive standard value and a greater certified value. Percentages can’t exceed 100%.",
      );
    }
    if (kind === "percent_off") {
      return {
        standard: { kind, percent_bps: standard },
        certified: { kind, percent_bps: certified },
      };
    }
    return {
      standard: {
        kind,
        amount_minor: standard,
        currency_code: defaultCurrency,
      },
      certified: {
        kind,
        amount_minor: certified,
        currency_code: defaultCurrency,
      },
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
