import type { Database, Json } from "../../supabase/types/database";
import { supabase } from "./supabase";

// BA-1 client contract (docs/engineering/INTERFACES.md). The database decides
// every status; these calls only read it or ask for a change.
type Functions = Database["public"]["Functions"];
type Row<N extends keyof Functions> =
  Functions[N]["Returns"] extends (infer R)[] ? R : never;
type Nullable<T, K extends keyof T> = Omit<T, K> & {
  [P in K]: T[P] | null;
};

export type BusinessTermsStatus = Nullable<
  Row<"business_terms_status">,
  | "terms_version"
  | "terms_title"
  | "terms_body"
  | "accepted_version"
  | "accepted_at"
  | "accepted_body"
  | "signature_due_at"
>;
export type OfferHold = Nullable<
  Row<"organization_offer_holds">,
  "decision_reason"
>;
export type PlatformOrganization = Nullable<
  Row<"platform_organizations">,
  | "verified_at"
  | "public_email"
  | "public_phone"
  | "website_url"
  | "owner_name"
  | "owner_email"
  | "terms_version"
  | "terms_accepted_at"
>;
export type PlatformHeldOffer = Nullable<
  Row<"platform_held_offers">,
  | "summary"
  | "details"
  | "terms"
  | "redemption_instructions"
  | "disclosure"
  | "event_title"
  | "image_path"
  | "destination_url"
>;
export type PlatformMember = Nullable<
  Row<"platform_organization_members">,
  "full_name" | "email"
>;
export type OrganizationAction = "approve" | "reject" | "suspend" | "reinstate";

function client() {
  if (!supabase) throw new Error("Connection unavailable");
  return supabase;
}

/** Undefined when the organization is not a business (shelters, programs). */
export async function readBusinessTermsStatus(organizationId: string) {
  const { data, error } = await client().rpc("business_terms_status", {
    p_organization_id: organizationId,
  });
  if (error) throw error;
  return (data as BusinessTermsStatus[] | null)?.[0];
}

export async function acceptBusinessTerms(
  organizationId: string,
  version: string,
) {
  const { data, error } = await client().rpc("accept_business_terms", {
    p_organization_id: organizationId,
    p_terms_version: version,
    p_accepted: true,
  });
  if (error) throw error;
  const row = (data as Row<"accept_business_terms">[] | null)?.[0];
  if (!row) throw new Error("Missing acceptance result");
  return row;
}

export async function readOfferHolds(organizationId: string) {
  const { data, error } = await client().rpc("organization_offer_holds", {
    p_organization_id: organizationId,
  });
  if (error) throw error;
  return (data as OfferHold[] | null) ?? [];
}

/** What would send this unsaved offer to our review. Saves nothing. */
export async function checkOfferWording(
  organizationId: string,
  offer: Record<string, Json | undefined>,
) {
  const { data, error } = await client().rpc("check_offer_wording", {
    p_organization_id: organizationId,
    p_offer: offer,
  });
  if (error) throw error;
  return Array.isArray(data) ? (data as string[]) : [];
}

export type RewardRuleNotice = Row<"offer_reward_rule_notices">;

/** Live offers from before the double rule, and when each one pauses. */
export async function readRewardRuleNotices(organizationId: string) {
  const { data, error } = await client().rpc("offer_reward_rule_notices", {
    p_organization_id: organizationId,
  });
  if (error) throw error;
  return (data as RewardRuleNotice[] | null) ?? [];
}

/**
 * Adds a category to the business through save_partner_profile, keeping the
 * ones already saved. Client roles cannot write the category table directly.
 */
export async function addBusinessCategory(
  organizationId: string,
  categoryId: string,
) {
  const db = client();
  const [profile, saved] = await Promise.all([
    db
      .from("organization_partner_profiles")
      .select("updated_at")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    db
      .from("organization_categories")
      .select("category_id")
      .eq("organization_id", organizationId),
  ]);
  if (profile.error) throw profile.error;
  if (saved.error) throw saved.error;
  const categories = (saved.data ?? []).map((row) => row.category_id as string);
  if (categories.includes(categoryId)) return;
  const { error } = await db.rpc("save_partner_profile", {
    p_organization_id: organizationId,
    p_profile: { categories: [...categories, categoryId] },
    p_expected_updated_at: profile.data?.updated_at ?? undefined,
  });
  if (error) throw error;
}
