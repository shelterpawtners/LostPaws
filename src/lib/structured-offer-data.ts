import type { Database, Tables } from "../../supabase/types/database";
import { supabase } from "./supabase";
import { marketSides, type MarketSide } from "./business-catalog";
import {
  applicabilityNames,
  rewardForms,
  type DraftRevision,
  type RunOfferOperation,
  type StructuredBenefit,
  type StructuredDraft,
  type StructuredOfferOperations,
} from "./structured-offer";

type GeneratedFunctions = Database["public"]["Functions"];
type OperationName = keyof StructuredOfferOperations & keyof GeneratedFunctions;
export const runStructuredOfferOperation: RunOfferOperation = async <
  N extends OperationName,
>(
  name: N,
  args: StructuredOfferOperations[N]["args"],
) => {
  const client = getClient();
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  if (!Array.isArray(data) || !data[0])
    throw new Error("Missing offer response");
  return data[0] as StructuredOfferOperations[N]["result"];
};

type OfferListRow = Pick<
  Tables<"offer_versions">,
  "id" | "offer_id" | "title" | "version_number" | "status"
>;
type Binding = Pick<Tables<"offer_market_sides">, "offer_id" | "market_side">;
export type ExistingOfferDraft = DraftRevision & {
  side: MarketSide;
  data: StructuredDraft;
};

function getClient() {
  if (!supabase) throw new Error("Offer connection unavailable");
  return supabase;
}

export async function loadStructuredOffers(organizationId: string) {
  const client = getClient();
  const sides = await client
    .from("offer_market_sides")
    .select("offer_id,market_side")
    .eq("organization_id", organizationId);
  if (sides.error) throw sides.error;
  const bindings: Binding[] = sides.data;
  if (!bindings.length) return [];
  const { data, error } = await client
    .from("offer_versions")
    .select("id,offer_id,title,version_number,status")
    .in(
      "offer_id",
      bindings.map(({ offer_id }) => offer_id),
    )
    .in("status", ["draft", "scheduled", "published", "paused"])
    .order("created_at", { ascending: false });
  if (error) throw error;
  const sidesByOffer = new Map(
    bindings.map(({ offer_id, market_side }) => [offer_id, market_side]),
  );
  return (data as OfferListRow[]).flatMap((row) => {
    const side = marketSides.find(
      (candidate) => candidate === sidesByOffer.get(row.offer_id),
    );
    return side ? [{ ...row, side }] : [];
  });
}

type BenefitRow = Pick<
  Tables<"offer_version_benefits">,
  | "tier"
  | "benefit_kind"
  | "percent_bps"
  | "amount_minor"
  | "currency_code"
  | "buy_quantity"
  | "reward_quantity"
  | "get_discount_bps"
  | "free_item_id"
  | "free_item_label"
>;

function draftBenefit(row: BenefitRow | undefined): StructuredBenefit | null {
  if (!row) return null;
  const item = row.free_item_id
    ? { free_item_id: row.free_item_id }
    : row.free_item_label
      ? { free_item_label: row.free_item_label }
      : {};
  switch (row.benefit_kind) {
    case "percent_off":
      return row.percent_bps === null
        ? null
        : { kind: "percent_off", percent_bps: row.percent_bps };
    case "amount_off":
      return row.amount_minor === null || !row.currency_code
        ? null
        : {
            kind: "amount_off",
            amount_minor: row.amount_minor,
            currency_code: row.currency_code,
          };
    case "free_item":
      return row.reward_quantity === null
        ? null
        : { kind: "free_item", reward_quantity: row.reward_quantity, ...item };
    case "buy_x_get_y":
      return row.reward_quantity === null ||
        row.buy_quantity === null ||
        row.get_discount_bps === null
        ? null
        : {
            kind: "buy_x_get_y",
            reward_quantity: row.reward_quantity,
            buy_quantity: row.buy_quantity,
            get_discount_bps: row.get_discount_bps,
            ...item,
          };
    default:
      return null;
  }
}

export async function readStructuredDraft(
  organizationId: string,
  versionId: string,
): Promise<ExistingOfferDraft> {
  const client = getClient();
  // Read the revision before the parts so a concurrent edit cannot authorize
  // saving a partially stale snapshot.
  const version = await client
    .from("offer_versions")
    .select(
      "id,offer_id,draft_revision,status,title,summary,details,terms,redemption_instructions,disclosure,starts_at,ends_at,source_url,per_user_limit,per_pet_limit,availability_limit",
    )
    .eq("id", versionId)
    .maybeSingle();
  if (version.error) throw version.error;
  if (!version.data || version.data.status !== "draft")
    throw new Error("Offer draft unavailable");

  const [binding, scope, scopeItems, policy, benefits, locations] =
    await Promise.all([
      client
        .from("offer_market_sides")
        .select("market_side")
        .eq("offer_id", version.data.offer_id)
        .eq("organization_id", organizationId)
        .maybeSingle(),
      client
        .from("offer_version_scopes")
        .select("scope_kind,item_group_id")
        .eq("offer_version_id", versionId)
        .eq("organization_id", organizationId)
        .maybeSingle(),
      client
        .from("offer_version_scope_items")
        .select("item_id")
        .eq("offer_version_id", versionId)
        .eq("organization_id", organizationId),
      client
        .from("offer_version_benefit_policies")
        .select("reward_form")
        .eq("offer_version_id", versionId)
        .eq("organization_id", organizationId)
        .maybeSingle(),
      client
        .from("offer_version_benefits")
        .select(
          "tier,benefit_kind,percent_bps,amount_minor,currency_code,buy_quantity,reward_quantity,get_discount_bps,free_item_id,free_item_label",
        )
        .eq("offer_version_id", versionId)
        .eq("organization_id", organizationId),
      client
        .from("offer_locations")
        .select("applicability")
        .eq("offer_version_id", versionId),
    ]);
  for (const result of [
    binding,
    scope,
    scopeItems,
    policy,
    benefits,
    locations,
  ])
    if (result.error) throw result.error;
  const side = marketSides.find(
    (candidate) => candidate === binding.data?.market_side,
  );
  if (!side) throw new Error("Offer market side unavailable");
  const row = version.data;
  const data: StructuredDraft = {
    title: row.title,
    summary: row.summary,
    details: row.details,
    terms: row.terms ?? "",
    redemption_instructions: row.redemption_instructions,
    disclosure: row.disclosure,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    destination_url: row.source_url,
    per_guardian_limit: row.per_user_limit,
    per_pet_limit: row.per_pet_limit,
    availability_limit: row.availability_limit,
  };
  const applicability = locations.data?.[0]?.applicability;
  if (applicability && Object.hasOwn(applicabilityNames, applicability))
    data.applicability = applicability as StructuredDraft["applicability"];
  if (scope.data?.scope_kind === "all") data.scope = { kind: "all" };
  if (scope.data?.scope_kind === "group" && scope.data.item_group_id)
    data.scope = { kind: "group", group_id: scope.data.item_group_id };
  if (scope.data?.scope_kind === "items")
    data.scope = {
      kind: "items",
      item_ids: (scopeItems.data ?? []).map(({ item_id }) => item_id),
    };
  const reward = policy.data?.reward_form;
  if (reward && Object.hasOwn(rewardForms, reward))
    data.reward_form = reward as StructuredDraft["reward_form"];
  const rows: BenefitRow[] = benefits.data ?? [];
  if (rows.length)
    data.benefits = {
      standard: draftBenefit(rows.find(({ tier }) => tier === "standard")),
      certified: draftBenefit(rows.find(({ tier }) => tier === "certified")),
    };
  return {
    offer_version_id: versionId,
    draft_revision: row.draft_revision,
    side,
    data,
  };
}
