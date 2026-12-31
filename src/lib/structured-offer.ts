import type { MarketSide } from "./business-catalog";
import { benefitDescription as describeBenefit } from "./offer-benefits";
import type { ClaimLimits } from "./offer-claim-limits";

export const structuredOfferPath = "/partner/offers";

export const rewardForms = {
  greater_value: "Greater value for Certified Shelter Pets",
  doubled: "Double the reward quantity for Certified Shelter Pets",
  certified_only: "Certified Shelter Pets only",
} as const;
export type RewardForm = keyof typeof rewardForms;
/** issue 607: shown wherever a missing shelter pledge stops an offer. */
export const pledgeRequired =
  "Add a shelter pledge of $1 or more that starts no later than this offer. Guardians can’t see the offer without one.";
/** How a certified-only offer is disclosed wherever it shows. */
export const certifiedOnlyLabel = "Certified shelter pets only";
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

export type StructuredDraft = Partial<ClaimLimits> & {
  title?: string;
  summary?: string;
  details?: string | null;
  terms?: string;
  redemption_instructions?: string | null;
  disclosure?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  open_ended?: boolean;
  destination_url?: string | null;
  event_id?: string | null;
  /** USD minor units, before the discount. */
  standard_price_minor?: number;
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
  end_choice_missing: "Choose an end date or No expiration.",
  standard_price_missing: "Enter the standard price.",
  shelter_reward_not_double:
    "Make the shelter pet reward at least double the standard one.",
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
export type StructuredOfferPreview = ClaimLimits & {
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
  event_title: string | null;
  image_path: string | null;
  applicability: string[];
  starts_at: string | null;
  ends_at: string | null;
  open_ended?: boolean;
  standard_price_minor?: number | null;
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
  /** "held": nothing went live; Shelter Pawtners reviews the draft first. */
  version_status: "published" | "scheduled" | "held";
  published_at: string | null;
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
  start_structured_offer_revision: {
    args: { p_offer_id: string };
    result: DraftRevision & { version_number: number; changed: boolean };
  };
  set_structured_offer_status: {
    args: { p_offer_id: string; p_action: "pause" | "resume" | "end" };
    result: {
      offer_status: "active" | "suspended" | "expired";
      changed: boolean;
    };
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
          "Some offer details were refused. Check the dates, link, reward values and claim limits.",
        issues,
      };
    case "23503":
      return {
        stale: false,
        message:
          "message" in problem &&
          problem.message === "Event not found or not published"
            ? "Choose an event that is published, or clear the event."
            : "A selected group or item is unavailable for this market side.",
        issues,
      };
    case "23514":
      return {
        stale: false,
        message:
          "hint" in problem &&
          problem.hint === "offer_rejected" &&
          "message" in problem &&
          typeof problem.message === "string"
            ? problem.message
            : "hint" in problem && problem.hint === "pledge_required"
              ? pledgeRequired
              : "hint" in problem && problem.hint === "terms_signature_needed"
                ? "The business terms changed. An owner needs to accept them before a new offer goes live. Your draft is saved."
                : "hint" in problem && problem.hint === "shop_address_missing"
                  ? "Add your Pawtner address, then publish. Guardians need it to find you."
                  : "message" in problem &&
                      problem.message ===
                        "A demo event cannot be linked to a live offer"
                    ? "Choose a published event available to this offer, or clear the event."
                    : "The offer can’t advance in its current state. Check the market side, scope and benefits.",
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
  return benefit
    ? (describeBenefit(benefit) ?? "Value pending")
    : "No benefit for this eligibility tier.";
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
