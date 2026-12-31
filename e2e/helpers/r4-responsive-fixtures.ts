import type { Page } from "@playwright/test";
import { blockEverythingElse, json, mockBackend } from "./intercepted-harness";

export const pet = {
  id: "10000000-0000-4000-8000-000000000403",
  name: "Juniper",
  species: "dog",
  breed: "Collie",
  record_status: "active",
  life_status: "living",
};
export const organization = {
  id: "20000000-0000-4000-8000-000000000403",
  public_name: "Fern Pet Care",
  organization_type: "pet_business",
  status: "active",
};
export const offerId = "30000000-0000-4000-8000-000000000403";
export const offerPath = "/offers/structured/" + offerId;
export const offerTitle = "Weekend grooming savings";
export const offerBusinessLogoPath = organization.id + "/fixture-logo.png";
const fixtures: Record<string, unknown[]> = {
  guardianships: [{ relationship: "primary", pets: pet }],
  organizations: [organization],
  organization_memberships: [
    {
      organization_id: organization.id,
      organizations: organization,
      role: "owner",
    },
  ],
  organization_market_sides: [{ market_side: "pets", status: "active" }],
  organization_partner_profiles: [
    { public_description: "Pet grooming and care." },
  ],
  user_roles: [{ role_code: "guardian" }],
};

export async function installFixtures(
  page: Page,
  saves: unknown[] = [],
  administrator = false,
  businessLogoPath: string | null = null,
) {
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "POST" && name === "validate_redemption_code") {
      await json(route, [
        {
          claim_id: "fixture-code",
          offer_title: offerTitle,
          business_name: organization.public_name,
          status: "claimed",
          expires_at: "2098-06-30T23:30:00Z",
          tier_applied: "certified",
          certified_shelter_pet: true,
          benefit: { kind: "percent_off", percent_bps: 2000 },
        },
      ]);
      return true;
    }
    if (method === "POST" && name === "save_partner_profile") {
      saves.push(route.request().postDataJSON());
      await json(route, {
        profile_updated_at: "2026-12-06T12:00:00Z",
        publication_status: "draft",
      });
      return true;
    }
    if (method === "POST" && name === "public_city_offer_ids") {
      await json(route, []);
      return true;
    }
    if (method === "POST" && name === "public_structured_offers") {
      await json(route, [
        {
          offer_id: offerId,
          offer_version_id: offerId,
          business_name: organization.public_name,
          market_side: "pets",
          business_logo_path: businessLogoPath,
          title: offerTitle,
          summary: "Save on a weekend self-service pet wash.",
          terms: "Show your code at the counter before paying.",
          applicability: ["all_organization_locations"],
          published_at: "2026-01-01T12:00:00Z",
          ends_at: "2098-06-30T23:30:00Z",
          scope_kind: "all",
          scope_item_names: [],
          reward_form: "standard_only",
          standard_benefit: { kind: "percent_off", percent_bps: 1000 },
        },
      ]);
      return true;
    }
    if (method === "POST" && name === "preview_offer_claim") {
      await json(route, [
        {
          pet_id: null,
          offer_version_id: offerId,
          claimable: false,
          tier: null,
          reason: "pet_required",
          benefit: null,
        },
        {
          pet_id: pet.id,
          offer_version_id: offerId,
          claimable: true,
          tier: "standard",
          reason: "not_verified",
          benefit: { kind: "percent_off", percent_bps: 1000 },
        },
      ]);
      return true;
    }
    if (method === "POST" && name === "claim_structured_offer") {
      await json(route, [
        { tier_applied: "standard", redeem_code: "1".repeat(64) },
      ]);
      return true;
    }
    if (method === "POST" && name === "public_partner_impact_summary") {
      await json(route, null);
      return true;
    }
    if (method === "POST" && name === "guardian_activity_feed") {
      await json(route, []);
      return true;
    }
    if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
    const query = new URL(route.request().url()).searchParams;
    const values =
      name === "user_roles" && administrator
        ? [{ role_code: "platform_admin" }]
        : name === "shelter_confirmation_reviews" && administrator
          ? [
              {
                id: "50000000-0000-4000-8000-000000000403",
                shelter_name: "Fixture shelter",
                shelter_email:
                  "verification-team-west-region-of-the-synthetic-fixture@example.invalid",
                responded_at: "2026-12-06T12:00:00Z",
              },
            ]
          : name === "user_roles" && query.has("role_code")
            ? []
            : (fixtures[name] ?? []);
    const acceptsObject = route
      .request()
      .headers()
      .accept?.includes("vnd.pgrst.object");
    await json(route, acceptsObject ? (values[0] ?? null) : values);
    return true;
  });
}
