import type { MarketSide } from "./business-catalog";
import { formatMoneyMinor } from "./currency";

export const structuredOfferPath = "/partner/offers/structured";

export const rewardForms = {
  greater_value: "Greater value for Certified Shelter Pets",
  doubled: "Double the reward quantity for Certified Shelter Pets",
  certified_only: "Certified Shelter Pets only",
} as const;
export type RewardForm = keyof typeof rewardForms;
export const applicabilityNames = {
  online: "Online",
  all_organization_locations: "All business locations",
  national: "Nationwide",
} as const;
type Applicability = keyof typeof applicabilityNames;

type FreeItem = { free_item_id?: string; free_item_label?: string };
export type StructuredBenefit =
  | { kind: "percent_off"; percent_bps: number }
  | { kind: "amount_off"; amount_minor: number; currency_code: string }
  | ({ kind: "free_item"; reward_quantity: number } & FreeItem)
  | ({
      kind: "buy_x_get_y";
      buy_quantity: number;
      reward_quantity: number;
      get_discount_bps: number;
    } & FreeItem);
export type StructuredScope =
  | { kind: "all" }
  | { kind: "group"; group_id: string; confirm_reconnection?: boolean }
  | { kind: "items"; item_ids: string[] };

export type StructuredDraft = {
  title?: string;
  summary?: string;
  details?: string | null;
  terms?: string;
  redemption_instructions?: string | null;
  disclosure?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  destination_url?: string | null;
  applicability?: Applicability;
  scope?: StructuredScope;
  reward_form?: RewardForm;
  benefits?: {
    standard: StructuredBenefit | null;
    certified: StructuredBenefit | null;
  };
};

export type OfferIssue = keyof typeof issueMessages;
const issueMessages = {
  title_missing: "Enter an offer title.",
  summary_missing: "Enter an offer summary.",
  terms_missing: "Enter the merchant terms.",
  redemption_instructions_missing:
    "Explain how Guardians can use this Pets offer.",
  offer_ended: "This offer has ended.",
  market_side_not_active: "Activate this market side before publishing.",
  scope_missing: "Select the catalog scope for this offer.",
  scope_items_empty: "Select at least one catalog item.",
  scope_item_not_active:
    "One or more selected catalog items are inactive. Update the offer scope.",
  scope_group_retired:
    "The selected catalog group is retired. Select an active group.",
  scope_group_reconnection_required:
    "Confirm you want to reconnect this restored catalog group.",
  scope_group_has_no_active_items:
    "The selected group needs at least one active catalog item.",
  benefit_policy_missing: "Choose a reward form.",
  certified_benefit_missing: "Enter a benefit for Certified Shelter Pets.",
  standard_benefit_missing: "Enter a standard benefit.",
  free_item_not_active:
    "The selected reward item is inactive. Choose an active item or enter a label.",
  merchant_terms_not_acknowledged:
    "Confirm the merchant terms after reviewing the preview.",
} as const;

export type PublicBenefit = {
  kind: StructuredBenefit["kind"];
  percent_bps: number | null;
  amount_minor: number | null;
  currency_code: string | null;
  buy_quantity: number | null;
  reward_quantity: number | null;
  get_discount_bps: number | null;
  free_item_label: string | null;
};
export type StructuredOfferPreview = {
  offer_id: string;
  offer_version_id: string;
  version_number: number;
  organization_id: string;
  business_name: string;
  market_side: MarketSide;
  title: string;
  summary: string | null;
  details: string | null;
  terms: string | null;
  redemption_instructions: string | null;
  disclosure: string | null;
  destination_url: string | null;
  image_path: string | null;
  applicability: string[];
  starts_at: string | null;
  ends_at: string | null;
  published_at: string | null;
  scope_kind: StructuredScope["kind"] | null;
  scope_group_name: string | null;
  scope_item_names: string[];
  reward_form: RewardForm | null;
  standard_benefit: PublicBenefit | null;
  certified_benefit: PublicBenefit | null;
};
export type DraftRevision = {
  offer_version_id: string;
  draft_revision: number;
};
export type DraftPreview = {
  ready: boolean;
  issues: string[];
  offer: StructuredOfferPreview;
};
export type PublishedOffer = {
  offer_id: string;
  offer_version_id: string;
  version_number: number;
  version_status: "published" | "scheduled";
  published_at: string;
};

// This contract mirrors Claude's DB-1 A fixture handoff in #311.
export type StructuredOfferOperations = {
  create_structured_offer: {
    args: {
      p_organization_id: string;
      p_market_side: MarketSide;
      p_draft: StructuredDraft;
      p_request_id: string;
    };
    result: DraftRevision & {
      offer_id: string;
      version_number: number;
      changed: boolean;
    };
  };
  save_structured_offer_draft: {
    args: {
      p_offer_version_id: string;
      p_expected_revision: number;
      p_draft: StructuredDraft;
    };
    result: { draft_revision: number; issues: string[] };
  };
  preview_structured_offer: {
    args: { p_offer_version_id: string };
    result: DraftPreview;
  };
  acknowledge_structured_offer_terms: {
    args: { p_offer_version_id: string; p_expected_revision: number };
    result: { draft_revision: number; acknowledged_at: string };
  };
  publish_structured_offer: {
    args: { p_offer_version_id: string; p_expected_revision: number };
    result: PublishedOffer;
  };
};
export type RunOfferOperation = <N extends keyof StructuredOfferOperations>(
  name: N,
  args: StructuredOfferOperations[N]["args"],
) => Promise<StructuredOfferOperations[N]["result"]>;

export function offerIssueMessage(issue: string) {
  return Object.hasOwn(issueMessages, issue)
    ? issueMessages[issue as OfferIssue]
    : "An offer requirement is unresolved. Reload the preview and try again.";
}

export function offerOperationFailure(error: unknown) {
  const problem = typeof error === "object" && error !== null ? error : {};
  const code = "code" in problem ? problem.code : undefined;
  const details =
    "details" in problem && typeof problem.details === "string"
      ? problem.details
      : "";
  const issues = details
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => Object.hasOwn(issueMessages, entry));
  switch (code) {
    case "40001":
      return {
        stale: true,
        message:
          "This draft changed since it was loaded. Reload it to review the latest version.",
        issues,
      };
    case "42501":
      return {
        stale: false,
        message:
          "This offer is unavailable to your account, or your role can’t make this change.",
        issues,
      };
    case "22023":
      return {
        stale: false,
        message:
          "Some offer details were refused. Check the dates, link and reward values.",
        issues,
      };
    case "23503":
      return {
        stale: false,
        message:
          "A selected group or item is unavailable for this market side.",
        issues,
      };
    case "23514":
      return {
        stale: false,
        message:
          "The offer can’t advance in its current state. Check the market side, scope and benefits.",
        issues,
      };
    default:
      return {
        stale: false,
        message: "We couldn’t confirm the last step. Try again.",
        issues,
      };
  }
}

/** Convert customer-entered decimal text exactly to hundredths. */
export function toHundredths(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const result =
    Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : null;
}

export function benefitDescription(benefit: PublicBenefit | null) {
  if (!benefit) return "No benefit for this eligibility tier.";
  const item = benefit.free_item_label;
  const quantity = benefit.reward_quantity;
  switch (benefit.kind) {
    case "percent_off":
      return benefit.percent_bps === null
        ? "Value pending"
        : `${benefit.percent_bps / 100}% off`;
    case "amount_off":
      if (benefit.amount_minor === null || !benefit.currency_code)
        return "Value pending";
      if (benefit.currency_code === "USD")
        return `${formatMoneyMinor(benefit.amount_minor)} off`;
      return `${benefit.amount_minor} ${benefit.currency_code} minor units off`;
    case "free_item":
      return `Get ${quantity} free ${quantity === 1 ? "item" : "items"}${item ? ` (${item})` : ""}`;
    case "buy_x_get_y": {
      const percent =
        benefit.get_discount_bps === null
          ? null
          : benefit.get_discount_bps / 100;
      const reward = percent === 100 ? "free" : `at ${percent}% off`;
      return `Buy ${benefit.buy_quantity}, get ${quantity} ${reward}${item ? ` (${item})` : ""}`;
    }
  }
}

export function localOfferDate(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}T${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

export function displayOfferDate(iso: string | null, fallback: string) {
  if (!iso) return fallback;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "full",
    timeStyle: "long",
  }).format(new Date(iso));
}
