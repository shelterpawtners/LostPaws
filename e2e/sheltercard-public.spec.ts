import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";
import {
  applySitePolicy,
  expectImageLoads,
} from "./helpers/site-content-policy";

// ShelterCARD pet page, public layer (#610 P1b): what a scan shows, what it
// never shows, and who gets it at /pets/:petId/card. Synthetic data.
const petId = "10000000-0000-4000-8000-000000000610";
const code = "SC-4F7A-21QX";
const tourDir = process.env.PERSONA_TOUR_DIR
  ? join(process.env.PERSONA_TOUR_DIR, "sheltercard")
  : undefined;

const card = {
  status: "certified",
  certificate_code: code as string | null,
  shelter_name: "Synthetic County Animal Shelter" as string | null,
  issued_on: "2026-11-08" as string | null,
  pet_name: "Biscuit" as string | null,
  species: "dog" as string | null,
  breed: "Weimaraner mix" as string | null,
  adopted: true,
};
const hidden = { pet_name: null, species: null, breed: null };
const unknown = {
  ...hidden,
  status: "unknown",
  certificate_code: null,
  shelter_name: null,
  issued_on: null,
};

function offer(n: number, business: string, title: string, bps: number) {
  return {
    offer_id: `20000000-0000-4000-8000-00000000000${n}`,
    organization_id: `30000000-0000-4000-8000-00000000000${n}`,
    business_name: business,
    title,
    summary: null,
    scope_item_names: [],
    standard_benefit: null,
    certified_benefit: { kind: "percent_off", percent_bps: bps },
    starts_at: null,
    ends_at: null,
    open_ended: true,
    published_at: "2026-12-01T12:00:00Z",
    per_guardian_limit: null,
    per_pet_limit: 1,
  };
}
const offers = [
  offer(1, "Synthetic Groomers", "Dog bath and brush", 2000),
  offer(2, "Synthetic Pet Supply", "Cat litter", 3000),
  offer(3, "Synthetic Bakery", "Any treat bag", 1000),
  offer(4, "Synthetic Studio", "Portrait session", 1500),
];

async function install(
  page: Page,
  {
    row = card as object,
    refs = [code],
    signedIn = false,
    offersFail = false,
    limited = false,
    listed = undefined as object | undefined,
    photoFails = false,
  } = {},
) {
  await blockEverythingElse(page);
  await mockBackend(
    page,
    async (route, path, method) => {
      if (method === "POST" && path === "/rest/v1/rpc/public_sheltercard") {
        expect(refs).toContain(route.request().postDataJSON().p_ref);
        if (limited)
          await json(
            route,
            {
              code: "P0001",
              message: "Too many incorrect codes.",
              hint: "too_many_attempts",
              details: null,
            },
            400,
          );
        else await json(route, [row]);
        return true;
      }
      if (method === "POST" && path === "/rest/v1/rpc/public_adoptable_pet") {
        expect(refs).toContain(route.request().postDataJSON().p_ref);
        await json(route, listed ? [listed] : []);
        return true;
      }
      if (path.startsWith("/storage/v1/object/shelter-pet-photos/")) {
        if (photoFails) await json(route, { message: "not found" }, 400);
        else
          await route.fulfill({
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>',
            contentType: "image/svg+xml",
            headers: { "access-control-allow-origin": "*" },
          });
        return true;
      }
      if (method === "POST" && path === "/rest/v1/rpc/pawsport_view") {
        expect(signedIn).toBe(true);
        await json(
          route,
          { code: "42501", message: "PawsPort not found", hint: null },
          403,
        );
        return true;
      }
      if (path === "/rest/v1/rpc/public_community_programs") {
        if (offersFail) await json(route, { message: "down" }, 500);
        else
          await json(route, [
            { program_id: "40000000-0000-4000-8000-000000000001" },
          ]);
        return true;
      }
      if (path === "/rest/v1/rpc/public_city_offer_ids") {
        await json(route, []);
        return true;
      }
      if (path === "/rest/v1/rpc/public_structured_offers") {
        await json(route, offers);
        return true;
      }
      if (path === "/rest/v1/rpc/public_giving_back_offer_ids") {
        await json(route, []);
        return true;
      }
      if (method === "GET" && path.startsWith("/rest/v1/")) {
        await json(route, []);
        return true;
      }
      return false;
    },
    // Skips the stored session, so the visitor is signed out.
    { mockPasswordSignIn: !signedIn },
  );
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280] as const) {
  test(`at ${width}px a scan answers first, then shows the card and offers`, async ({
    page,
  }, info) => {
    await install(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/verify/${code}`);

    const verdict = page.getByRole("heading", {
      level: 1,
      name: "Biscuit is a Certified Shelter Pet",
    });
    await expect(verdict).toBeInViewport();
    const facts = page.locator(".scPublic__facts");
    await expect(facts).toContainText(code);
    await expect(facts).toContainText("Dog, weimaraner mix");
    await expect(facts).toContainText("Synthetic County Animal Shelter");
    await expect(facts).toContainText("8 Nov 2026");
    await expect(facts).toContainText("Adopted from");

    // The card's front, with no punches: offer activity is the Guardian's own.
    await expect(
      page.getByRole("region", { name: "Biscuit’s ShelterCARD, front" }),
    ).toBeVisible();
    await expect(page.locator(".scPunches")).toHaveCount(0);
    // A scan never shows when the Guardian joined.
    await expect(page.locator(".scFront__founding")).toHaveCount(0);
    await expect(page.locator(".scPublic img[alt^='Photo']")).toHaveCount(0);

    // Three offers in the book's order for a dog; the cat offer is not first.
    const coupons = page.locator(".scPage__offers .scbCoupon");
    await expect(coupons).toHaveCount(3);
    await expect(coupons.first()).toContainText("Dog bath and brush");
    await expect(
      page.getByRole("link", {
        name: "See every offer in the Offer Rewards Book",
      }),
    ).toHaveAttribute("href", "/royal-oak/book#offers");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex",
    );

    await page.screenshot({
      path: info.outputPath(`public-${width}.png`),
      fullPage: true,
    });
    if (tourDir) {
      mkdirSync(tourDir, { recursive: true });
      await page.screenshot({
        path: join(tourDir, `public-${width}.png`),
        fullPage: true,
      });
    }
    const axe = await new AxeBuilder({ page }).include(".scPublic").analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

test("a certified pet still in the shelter is not called adopted", async ({
  page,
}) => {
  await install(page, { row: { ...card, adopted: false } });
  await page.goto(`/verify/${code}`);
  await expect(page.locator(".scPublic__facts")).toContainText("Shelter");
  await expect(
    page.getByRole("region", { name: "Biscuit’s ShelterCARD, front" }),
  ).toContainText("From");
  await expect(page.locator(".scPublic")).not.toContainText("Adopted from");
});

const listed = {
  shelter_name: "Synthetic County Animal Shelter",
  pet_name: "Biscuit",
  species: "dog",
  breed: "Weimaraner mix",
  sex: "male",
  birth_year: 2023,
  photo_path: "shelter/pet/photo.jpg",
};

for (const width of [390, 768, 1280] as const) {
  test(`at ${width}px an adoptable pet has its own page and a share link`, async ({
    page,
  }, info) => {
    await install(page, { listed });
    await applySitePolicy(page);
    await page.addInitScript(() => {
      // The fallback path: no share sheet, so the link is copied.
      Object.defineProperty(navigator, "share", { value: undefined });
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) => {
            document.body.dataset.copied = text;
          },
        },
      });
    });
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/verify/${code}`);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "I’m Biscuit, and I’m adoptable",
      }),
    ).toBeInViewport();
    await expectImageLoads(page.getByAltText("Photo of Biscuit"));
    const facts = page.locator(".scPublic__facts");
    await expect(facts).toContainText("About 2023");
    await expect(facts).toContainText("Synthetic County Animal Shelter");
    await expect(page.locator(".scPublic")).toContainText(
      "This page does not show health information.",
    );
    await expect(page.locator(".scPublic")).not.toContainText("Adopted from");

    await page.getByRole("button", { name: "Share Biscuit" }).click();
    await expect(page.getByText("Link copied.")).toBeVisible();
    expect(await page.evaluate(() => document.body.dataset.copied)).toBe(
      `${new URL(page.url()).origin}/verify/${code}`,
    );

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: info.outputPath(`adoptable-${width}.png`),
      fullPage: true,
    });
    if (tourDir) {
      mkdirSync(tourDir, { recursive: true });
      await page.screenshot({
        path: join(tourDir, `adoptable-${width}.png`),
        fullPage: true,
      });
    }
    const axe = await new AxeBuilder({ page }).include(".scPublic").analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

test("the adoptable page leaves out a photo it cannot open", async ({
  page,
}) => {
  await install(page, { listed, photoFails: true });
  await page.goto(`/verify/${code}`);
  await expect(
    page.getByRole("heading", { name: "I’m Biscuit, and I’m adoptable" }),
  ).toBeVisible();
  await expect(page.locator(".scAdopt__photo")).toHaveCount(0);
});

test("a withdrawn card says so and offers nothing", async ({ page }, info) => {
  await install(page, { row: { ...card, ...hidden, status: "withdrawn" } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/verify/${code}`);
  await expect(
    page.getByRole("heading", { name: "This ShelterCARD was withdrawn" }),
  ).toBeVisible();
  await expect(page.locator(".scFace, .scPage__offers")).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).include(".scPublic").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await page.screenshot({ path: info.outputPath("withdrawn.png") });
});

test("a wrong code and too many checks read as different answers", async ({
  page,
}) => {
  await install(page, { row: unknown, refs: ["SC-2222-2222"] });
  await page.goto("/verify/SC-2222-2222");
  await expect(
    page.getByRole("heading", { name: "No ShelterCARD matches this code" }),
  ).toBeVisible();
  await page.context().unrouteAll();
  await install(page, { refs: ["SC-2222-2222"], limited: true });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Too many checks" }),
  ).toBeVisible();
});

test("offers failing never hides the adoption check", async ({ page }) => {
  await install(page, { offersFail: true });
  await page.goto(`/verify/${code}`);
  await expect(
    page.getByText("The adoption check is not affected."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Biscuit is a Certified Shelter Pet" }),
  ).toBeVisible();
});

for (const signedIn of [false, true]) {
  test(`/pets/:petId/card shows a ${signedIn ? "signed-in stranger" : "signed-out visitor"} the public layer`, async ({
    page,
  }) => {
    await install(page, { refs: [petId], signedIn });
    await page.goto(`/pets/${petId}/card`);
    await expect(
      page.getByRole("heading", { name: "Biscuit is a Certified Shelter Pet" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Your pet? Sign in for the full card" }),
    ).toHaveAttribute("href", `/login?next=%2Fpets%2F${petId}%2Fcard`);
  });
}
