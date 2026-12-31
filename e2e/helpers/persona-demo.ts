import type { Page, Route } from "@playwright/test";
import { blockEverythingElse, json, mockBackend } from "./intercepted-harness";

/*
 * Persona demo accounts for the intercepted backend (issue #598).
 *
 * One demo account per persona: the nine /participate/<slug> landings plus the
 * platform administrator. Every account is synthetic (@example.test) and only
 * ever exists inside the browser mock; nothing here touches a real backend.
 *
 * Reuse:
 *   const demo = await installPersonaDemo(page, personaDemo("guardians"));
 *   // starts signed out; /auth/v1/signup and password sign-in return the
 *   // persona's session. Call demo.seed() to make the account "set up"
 *   // (roles, organization membership, pets) for screens after onboarding.
 *   demo.unmocked  // backend calls this fixture did not model (answered empty)
 *
 * Fields:
 *   slug          /participate/<slug> landing, or "platform-admin"
 *   accountType   /register?type=<accountType>, or null when the persona has
 *                 no self-serve sign-up yet (signs in through /login instead)
 *   roles         user_roles.role_code rows after seed()
 *   organization  the org the persona belongs to (null for Guardians, volunteers
 *                 and the platform admin)
 *   offersPath    where that persona should find offers or benefits
 *   offers        sample visible structured offers relevant to the persona
 */

export type PersonaDemo = {
  slug: string;
  label: string;
  email: string;
  displayName: string;
  accountType: "guardian" | "shelter" | "petbiz" | "rave_vendor" | null;
  roles: string[];
  organization: {
    id: string;
    public_name: string;
    organization_type: string;
    organization_type_code: string;
  } | null;
  marketSide: "pets" | "people" | null;
  offersPath: string;
  offers: Record<string, unknown>[];
};

export const DEMO_PASSWORD = "Demo-only-persona-tour-598!";

const uuid = (n: number, kind = 1) =>
  `${kind}0000000-0000-4000-8000-${String(598000 + n).padStart(12, "0")}`;

const offer = (
  n: number,
  business: string,
  market: "pets" | "people",
  title: string,
  summary: string,
  percent: number,
) => ({
  offer_id: uuid(n, 3),
  offer_version_id: uuid(n, 3),
  business_name: business,
  market_side: market,
  business_logo_path: null,
  title,
  summary,
  terms: "Show your ShelterCARD code at the counter before paying.",
  applicability: ["all_organization_locations"],
  published_at: "2026-12-01T12:00:00Z",
  ends_at: "2027-06-30T23:30:00Z",
  scope_kind: "all",
  scope_item_names: [],
  reward_form: "certified_only",
  certified_benefit: { kind: "percent_off", percent_bps: percent * 100 },
});

/** Offers a shelter pet Guardian could see in the Shelter Saver Marketplace. */
const guardianOffers = [
  offer(
    1,
    "Demo Fern Pet Care",
    "pets",
    "Grooming for new shelter pets",
    "First full groom for a recently adopted shelter pet.",
    15,
  ),
  offer(
    2,
    "Demo Main Street Cafe",
    "people",
    "Coffee for shelter pet Guardians",
    "A drink on us for Royal Oak shelter pet Guardians.",
    10,
  ),
];

const org = (n: number, name: string, type: string, code = type) => ({
  id: uuid(n, 2),
  public_name: name,
  organization_type: type,
  organization_type_code: code,
});

export const PERSONA_DEMOS: PersonaDemo[] = [
  {
    slug: "guardians",
    label: "Guardian",
    accountType: "guardian",
    roles: ["guardian"],
    organization: null,
    marketSide: null,
    offersPath: "/marketplace",
    offers: guardianOffers,
  },
  {
    slug: "shelters-and-rescues",
    label: "Shelter",
    accountType: "shelter",
    roles: ["shelter_member"],
    organization: org(2, "Demo Royal Oak Animal Shelter", "shelter"),
    marketSide: null,
    offersPath: "/dashboard",
    offers: guardianOffers,
  },
  {
    slug: "pet-businesses",
    label: "Pet Business",
    accountType: "petbiz",
    roles: ["partner_member"],
    organization: org(3, "Demo Fern Pet Care", "pet_business"),
    marketSide: "pets",
    offersPath: "/business",
    offers: [guardianOffers[0]],
  },
  {
    slug: "human-businesses",
    label: "Local Business",
    accountType: "rave_vendor",
    roles: ["partner_member"],
    organization: org(
      4,
      "Demo Main Street Cafe",
      "rave_vendor",
      "community_partner",
    ),
    marketSide: "people",
    offersPath: "/business",
    offers: [guardianOffers[1]],
  },
  {
    slug: "veterinary-practices",
    label: "Veterinary Practice",
    accountType: null,
    roles: [],
    organization: org(
      5,
      "Demo Woodward Veterinary Clinic",
      "pet_business",
      "veterinary_provider",
    ),
    marketSide: "pets",
    offersPath: "/marketplace",
    offers: guardianOffers,
  },
  {
    slug: "retailers-and-sponsors",
    label: "Retailer or Sponsor",
    accountType: null,
    roles: [],
    organization: org(
      6,
      "Demo Oakland Retail Sponsor",
      "pet_business",
      "sponsor",
    ),
    marketSide: "people",
    offersPath: "/marketplace",
    offers: guardianOffers,
  },
  {
    slug: "technology-providers",
    label: "Technology Provider",
    accountType: null,
    roles: [],
    organization: org(
      7,
      "Demo Shelter Software Co",
      "pet_business",
      "service_provider",
    ),
    marketSide: null,
    offersPath: "/marketplace",
    offers: guardianOffers,
  },
  {
    slug: "animal-welfare-networks",
    label: "Animal Welfare Network",
    accountType: null,
    roles: [],
    organization: org(
      8,
      "Demo Michigan Rescue Network",
      "shelter",
      "nonprofit_foundation",
    ),
    marketSide: null,
    offersPath: "/shelters",
    offers: guardianOffers,
  },
  {
    slug: "volunteers-and-community",
    label: "Volunteer",
    accountType: null,
    roles: [],
    organization: null,
    marketSide: null,
    offersPath: "/events",
    offers: guardianOffers,
  },
  {
    slug: "platform-admin",
    label: "Platform Admin",
    accountType: null,
    roles: ["platform_admin"],
    organization: null,
    marketSide: null,
    offersPath: "/administration",
    offers: guardianOffers,
  },
].map((p) => ({
  ...p,
  email: `demo-${p.slug}@example.test`,
  displayName: `Demo ${p.label}`,
})) as PersonaDemo[];

export const personaDemo = (slug: string) => {
  const found = PERSONA_DEMOS.find((p) => p.slug === slug);
  if (!found) throw new Error(`No persona demo for ${slug}`);
  return found;
};

/** Demo pet for the Guardian once seeded: adopted from the demo shelter. */
export const demoPet = {
  id: uuid(1, 1),
  name: "Demo Juniper",
  species: "dog",
  breed: "Collie mix",
  adopted_self_reported: true,
  record_status: "active",
  life_status: "living",
  pet_adoption_records: [{ record_status: "verified" }],
};

/** RPCs the shared harness already answers; leave them to it. */
const harnessRpcs = new Set([
  "offer_claim_details",
  "pawsport_offer_history",
  "pawsport_offer_summary",
  "my_paused_claims",
  "offer_reward_rule_notices",
  "public_partner_directory",
  "offer_standard_prices",
  "public_community_programs",
  "public_city_offer_ids",
  "public_directory_listing_profile",
  "public_directory_listing_page",
]);

export async function installPersonaDemo(page: Page, persona: PersonaDemo) {
  const userId = uuid(persona.slug.length + 50, 4);
  const user = {
    id: userId,
    aud: "authenticated",
    role: "authenticated",
    email: persona.email,
    email_confirmed_at: "2026-12-15T12:00:00Z",
    app_metadata: { provider: "email" },
    user_metadata: {
      full_name: persona.displayName,
      onboarding_type: persona.accountType ?? "guardian",
    },
    created_at: "2026-12-15T12:00:00Z",
  };
  const session = () => ({
    access_token: `demo-${persona.slug}-token`,
    refresh_token: `demo-${persona.slug}-refresh`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  });
  const state = {
    seeded: false,
    unmocked: [] as string[],
    writes: [] as string[],
    seed() {
      state.seeded = true;
    },
  };
  const o = persona.organization;
  const tables = (): Record<string, unknown[]> =>
    !state.seeded
      ? {}
      : {
          user_roles: persona.roles.map((role_code) => ({ role_code })),
          profiles: [{ id: userId, full_name: persona.displayName }],
          guardianships:
            persona.slug === "guardians"
              ? [{ relationship: "primary", status: "active", pets: demoPet }]
              : [],
          organizations: o ? [{ ...o, status: "active" }] : [],
          organization_memberships: o
            ? [
                {
                  organization_id: o.id,
                  organizations: { ...o, status: "active" },
                  role: "owner",
                  status: "active",
                },
              ]
            : [],
          organization_market_sides: persona.marketSide
            ? [{ market_side: persona.marketSide, status: "active" }]
            : [],
        };

  await blockEverythingElse(page);
  await mockBackend(
    page,
    async (route: Route, path: string, method: string) => {
      const url = new URL(route.request().url());
      if (path === "/auth/v1/signup" && method === "POST") {
        await json(route, session());
        return true;
      }
      if (path === "/auth/v1/token" && method === "POST") {
        await json(route, session());
        return true;
      }
      if (path === "/auth/v1/user") {
        await json(route, user);
        return true;
      }
      if (path === "/auth/v1/logout") {
        await route.fulfill({ status: 204 });
        return true;
      }
      if (path.startsWith("/rest/v1/rpc/")) {
        const name = path.split("/").at(-1) ?? "";
        if (
          harnessRpcs.has(name) ||
          name === "pet_directory_open" ||
          name === "direct_offers_open"
        )
          return false;
        if (name === "public_structured_offers") {
          await json(route, persona.offers);
          return true;
        }
        if (name === "public_partner_impact_summary") {
          await json(route, null);
          return true;
        }
        state.unmocked.push(`${method} rpc/${name}`);
        await json(route, []);
        return true;
      }
      if (!path.startsWith("/rest/v1/")) return false;
      const name = path.split("/").at(-1) ?? "";
      if (method !== "GET" && method !== "HEAD") {
        state.writes.push(`${method} ${name}`);
        const body = route.request().postDataJSON?.() ?? {};
        await json(route, { id: uuid(99, 5), ...body }, 201);
        return true;
      }
      const all = tables();
      if (!(name in all)) state.unmocked.push(`GET ${name}`);
      let rows = all[name] ?? [];
      const roleFilter = url.searchParams.get("role_code");
      if (name === "user_roles" && roleFilter?.startsWith("eq."))
        rows = rows.filter(
          (r) => (r as { role_code: string }).role_code === roleFilter.slice(3),
        );
      const single = route
        .request()
        .headers()
        .accept?.includes("vnd.pgrst.object");
      await json(route, single ? (rows[0] ?? null) : rows);
      return true;
    },
    { mockPasswordSignIn: true },
  );
  return state;
}
