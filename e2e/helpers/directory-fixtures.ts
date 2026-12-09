import type { Page } from "@playwright/test";
import {
  blockEverythingElse,
  json,
  mockBackend,
  resetBlocked,
} from "./intercepted-harness";

const logoPath = "20000000-0000-4000-8000-0000000000a1/logo.png";
const brokenLogoPath = "20000000-0000-4000-8000-0000000000b9/missing.png";
const publicLogoPrefix = "/storage/v1/object/public/organization-assets/";

export const partners = [
  {
    organization_id: "20000000-0000-4000-8000-0000000000a1",
    business_name: "Fern Pet Care",
    logo_path: logoPath,
    description: "Grooming and day care for adopted dogs and cats.",
    city: "Royal Oak",
    state: "MI",
    business_model: "physical",
    participation_state: "Registered",
  },
  {
    organization_id: "20000000-0000-4000-8000-0000000000a2",
    business_name: "Alder Online Supply",
    logo_path: null,
    description: "Food and supplies delivered across Michigan.",
    city: null,
    state: null,
    business_model: "online",
    participation_state: "Active partner",
  },
  {
    organization_id: "20000000-0000-4000-8000-0000000000a3",
    business_name: "Birch Mobile Vet Services With A Long Business Name",
    logo_path: null,
    description: "Mobile wellness visits.",
    city: "Ferndale",
    state: "MI",
    business_model: "mobile",
    participation_state: "Registered",
  },
];
const unpublishedOrg = "20000000-0000-4000-8000-0000000000b9";
const offer = (
  id: string,
  organization_id: string,
  business_name: string,
  business_logo_path: string,
) => ({
  offer_id: id,
  offer_version_id: id,
  organization_id,
  business_name,
  business_logo_path,
  market_side: "pets",
  title: `${business_name} savings`,
  summary: "A synthetic marketplace listing.",
  terms: "Show the private code before paying.",
  applicability: ["all_organization_locations"],
  scope_kind: "all",
  scope_item_names: [],
  reward_form: "standard_only",
  open_ended: true,
  standard_benefit: { kind: "percent_off", percent_bps: 1000 },
});

export async function installDirectoryFixtures(page: Page) {
  resetBlocked();
  await blockEverythingElse(page);
  await mockBackend(
    page,
    async (route, path, method) => {
      if (method === "GET" && path === publicLogoPrefix + logoPath) {
        await route.fulfill({
          contentType: "image/png",
          body: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAABgAAAAMCAYAAAB4MH11AAAAK0lEQVR4nGNgGDZAWNH6PzXxwFkQf2UDCqabBeji2PDgtmDoRDLNLBiyAADe1hY4imZmIwAAAABJRU5ErkJggg==",
            "base64",
          ),
        });
        return true;
      }
      if (method === "GET" && path === publicLogoPrefix + brokenLogoPath) {
        await route.fulfill({ status: 404 });
        return true;
      }
      const endpoint = path.split("/").at(-1);
      if (method !== "POST") return false;
      if (endpoint === "public_partner_directory") {
        await json(route, partners);
        return true;
      }
      if (endpoint === "public_partner_profile_details") {
        const { p_organization_id } = route.request().postDataJSON();
        const partner = partners.find(
          (row) => row.organization_id === p_organization_id,
        );
        await json(
          route,
          partner && {
            business_name: partner.business_name,
            logo_path: partner.logo_path,
            description: partner.description,
            business_model: partner.business_model,
            participation_state: partner.participation_state,
            social_links: [],
            locations: [],
            hours: [],
          },
        );
        return true;
      }
      if (endpoint === "public_structured_offers") {
        await json(route, [
          offer(
            "30000000-0000-4000-8000-0000000000a1",
            partners[0].organization_id,
            partners[0].business_name,
            logoPath,
          ),
          offer(
            "30000000-0000-4000-8000-0000000000b9",
            unpublishedOrg,
            "Unpublished Kennel",
            brokenLogoPath,
          ),
        ]);
        return true;
      }
      if (endpoint === "public_partner_impact_summary") {
        await json(route, null);
        return true;
      }
      return false;
    },
    { mockPasswordSignIn: true },
  );
}
