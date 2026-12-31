import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect } from "@playwright/test";
import { acceptBusinessTerms } from "./business-terms";

export async function publishOfferFixture(
  owner: SupabaseClient,
  title: string,
  perGuardianLimit?: number,
) {
  const { data: auth, error: authError } = await owner.auth.getUser();
  expect(authError).toBeNull();
  const onboarding = owner.from("organization_onboarding_drafts");
  const fixtureName = "Offer test business";
  const prepared = await onboarding.upsert(
    {
      created_by: auth.user!.id,
      partner_kind: "petbiz",
      form_data: {
        name: fixtureName,
        relationship: "independent",
        additionalLocations: [],
      },
      status: "editing",
    },
    { onConflict: "created_by", ignoreDuplicates: true },
  );
  expect(prepared.error).toBeNull();
  const saved = await onboarding
    .select("id,form_data")
    .eq("created_by", auth.user!.id)
    .single();
  expect(saved.error).toBeNull();
  expect(saved.data!.form_data.name).toMatch(/^Offer test business(?: |$)/);
  const organization = await owner.rpc("create_partner_organization", {
    p_partner_kind: "petbiz",
    p_form: saved.data!.form_data,
    p_draft_id: saved.data!.id,
  });
  expect(organization.error).toBeNull();
  await acceptBusinessTerms(owner, organization.data);
  const activation = await owner.rpc("set_organization_market_side", {
    p_organization_id: organization.data,
    p_market_side: "pets",
    p_action: "activate",
  });
  expect(activation.error).toBeNull();

  const draft = await owner
    .rpc("create_structured_offer", {
      p_organization_id: organization.data,
      p_market_side: "pets",
      p_request_id: randomUUID(),
      p_draft: {
        title,
        open_ended: true,
        summary: "Structured offer fixture for browser QA.",
        terms: "Offer test terms.",
        redemption_instructions: "Show the private code.",
        applicability: "all_organization_locations",
        per_guardian_limit: perGuardianLimit,
        standard_price_minor: 5000,
        scope: { kind: "all" },
        reward_form: "greater_value",
        benefits: {
          standard: { kind: "percent_off", percent_bps: 2000 },
          certified: { kind: "percent_off", percent_bps: 4000 },
        },
      },
    })
    .single<{
      offer_id: string;
      offer_version_id: string;
      draft_revision: number;
    }>();
  expect(draft.error).toBeNull();
  const ack = await owner
    .rpc("acknowledge_structured_offer_terms", {
      p_offer_version_id: draft.data!.offer_version_id,
      p_expected_revision: draft.data!.draft_revision,
    })
    .single<{ draft_revision: number }>();
  expect(ack.error).toBeNull();
  const published = await owner.rpc("publish_structured_offer", {
    p_offer_version_id: draft.data!.offer_version_id,
    p_expected_revision: ack.data!.draft_revision,
  });
  expect(published.error).toBeNull();
  return draft.data!.offer_id;
}
