import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// Offer Rewards Book v1 (#610, BK-1): a read-only view over public_structured_offers,
// pawsport_view and pawsport_offer_summary. Synthetic data only.
const petId = "10000000-0000-4000-8000-000000000610";
const programId = "20000000-0000-4000-8000-000000000610";
const photo = fileURLToPath(
  new URL("../public/images/placeholder/guardian-hero.webp", import.meta.url),
);
const view = {
  pet_id: petId,
  edition: "certified",
  issued_on: "2026-11-08",
  pawsport_number: "SP0006100",
  identity: {
    name: "Biscuit",
    species: "dog",
    breed: "Weimaraner mix",
    photo_path: "synthetic/biscuit.webp",
  },
  certification: {
    code: "SC-6100-BOOK",
    issued_at: "2026-11-08T15:00:00Z",
    shelter_name: "Synthetic County Animal Shelter",
    status: "active",
  },
  guardian: {
    relationship: "primary",
    since: "2026-11-08T15:00:00Z",
    co_guardian_count: 0,
    preferences: {},
  },
  journey: [
    {
      at: "2026-09-02T12:00:00Z",
      kind: "shelter",
      type: "stray_intake",
      source: "Synthetic County Animal Shelter",
    },
    {
      at: "2026-11-08T15:00:00Z",
      kind: "verified",
      type: "adoption_verified",
      source: "Synthetic County Animal Shelter",
    },
  ],
  // Health data is present but must never appear in the book.
  health: { allergies: [{ allergen: "Chicken", reaction: "Itchy skin" }] },
  offers: { claims: [] },
  events: [],
};

const ends = "2098-06-30T12:00:00Z";
const publishedNow = new Date().toISOString();
function row(
  n: number,
  fields: {
    business: string;
    title: string;
    certified: Record<string, unknown> | null;
    standard?: Record<string, unknown> | null;
    items?: string[];
    published?: string;
  },
) {
  const id = `30000000-0000-4000-8000-00000000061${n}`;
  return {
    offer_id: id,
    offer_version_id: id,
    version_number: 1,
    organization_id: `40000000-0000-4000-8000-00000000061${n}`,
    business_name: fields.business,
    business_logo_path: null,
    market_side: "pets",
    title: fields.title,
    summary: null,
    details: null,
    terms: "Show your code before paying.",
    redemption_instructions: null,
    disclosure: null,
    destination_url: null,
    event_id: null,
    event_title: null,
    image_path: null,
    applicability: ["all_organization_locations"],
    starts_at: null,
    ends_at: ends,
    open_ended: false,
    published_at: fields.published ?? "2026-10-01T12:00:00Z",
    scope_kind: fields.items ? "items" : "all",
    scope_group_name: null,
    scope_item_names: fields.items ?? [],
    reward_form: "greater_value",
    standard_benefit: fields.standard ?? null,
    certified_benefit: fields.certified,
    per_guardian_limit: null,
    per_pet_limit: 1,
    availability_limit: null,
  };
}
const pct = (bps: number) => ({ kind: "percent_off", percent_bps: bps });
const groom = row(1, {
  business: "Synthetic Grooming Co",
  title: "Full groom for dogs",
  certified: pct(2500),
  standard: pct(1000),
});
const kitten = row(2, {
  business: "Synthetic Cat Clinic",
  title: "Kitten wellness exam",
  certified: pct(3000),
  standard: pct(500),
});
const food = row(3, {
  business: "Synthetic Pet Supply",
  title: "Food bag deal",
  items: ["Dry food bag"],
  certified: {
    kind: "buy_x_get_y",
    buy_quantity: 2,
    reward_quantity: 1,
    get_discount_bps: 10000,
  },
  published: publishedNow,
});
const exam = row(4, {
  business: "Synthetic Vet Clinic",
  title: "Welcome exam",
  certified: { kind: "amount_off", amount_minor: 1500, currency_code: "USD" },
  standard: { kind: "amount_off", amount_minor: 500, currency_code: "USD" },
});
const everyoneOnly = row(5, {
  business: "Synthetic Cafe",
  title: "Pup cup",
  certified: null,
  standard: pct(1000),
});
const offers = [kitten, food, everyoneOnly, exam, groom];
const couponPath = (o: { offer_id: string }) =>
  `/offers/structured/${o.offer_id}`;

async function install(page: Page) {
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const rpc = path.split("/").at(-1);
    if (method === "POST" && rpc === "pawsport_view") {
      expect(route.request().postDataJSON()).toEqual({ p_pet_id: petId });
      await json(route, view);
      return true;
    }
    if (method === "POST" && rpc === "pawsport_offer_summary") {
      expect(route.request().postDataJSON()).toEqual({ p_pet_id: petId });
      await json(route, [{ open_claims: 1, redeemed: 2, expired: 0 }]);
      return true;
    }
    if (method === "POST" && rpc === "public_city_offer_ids") {
      await json(route, []);
      return true;
    }
    if (method === "POST" && rpc === "public_community_programs") {
      await json(route, [
        { program_id: programId, slug: "royal-oak", name: "Royal Oak" },
      ]);
      return true;
    }
    if (method === "POST" && rpc === "public_structured_offers") {
      const body = route.request().postDataJSON();
      if (body.p_community_id)
        expect(body).toEqual({
          p_community_id: programId,
          p_market_side: "pets",
        });
      await json(route, offers);
      return true;
    }
    if (path.startsWith("/storage/v1/object/sign/pet-photos/")) {
      if (method === "POST")
        await json(route, {
          signedURL: "/object/sign/pet-photos/synthetic/biscuit.webp?token=t",
        });
      else await route.fulfill({ path: photo, contentType: "image/webp" });
      return true;
    }
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(
        route,
        route.request().headers().accept?.includes("vnd.pgrst.object")
          ? null
          : [],
      );
      return true;
    }
    return false;
  });
}

async function expectAccessible(page: Page) {
  // Let the page-turn finish so contrast is measured at full opacity.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((a) => (a as CSSAnimation).animationName === "scbTurn")
      .every((a) => a.playState !== "running"),
  );
  const axe = await new AxeBuilder({ page })
    .include(".scb")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    axe.violations.map(
      (v) =>
        `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
    ),
  ).toEqual([]);
}
async function expectNoOverflow(page: Page) {
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(scroll).toBeLessThanOrEqual(client);
}
const couponLinks = (page: Page) =>
  page.locator(".scbCoupon").getByRole("link", { name: /^Open coupon/ });

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await install(page);
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`pet book: cover, profile, front page and booklet at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    // Still pages for the evidence shots; the page-turn has its own test.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/pets/${petId}/book`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Biscuit’s Offer Rewards Book",
      }),
    ).toBeVisible();
    const cover = page.getByRole("region", { name: "Cover" });
    // The cover is the ShelterCARD's own front, with the small seal.
    const cardFront = cover.getByRole("region", {
      name: "Biscuit’s ShelterCARD, front",
    });
    await expect(cardFront).toContainText("Adopted from");
    await expect(
      cardFront.getByRole("img", { name: "ShelterCARD" }),
    ).toBeVisible();
    await expect(
      cardFront.getByRole("img", {
        name: "Seal of certification: Certified Adopted Shelter Pet",
      }),
    ).toBeVisible();
    await expect(
      cover.getByRole("link", { name: "Show my card at the counter" }),
    ).toHaveAttribute("href", `/pets/${petId}/card`);
    await expectNoOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: info.outputPath(`${width}-cover.png`) });

    await page
      .getByRole("navigation", { name: "Book contents" })
      .getByRole("link", { name: "About Biscuit" })
      .click();
    await expect(page).toHaveURL(/#about$/);
    const about = page.getByRole("region", { name: "About Biscuit" });
    await expect(about).toContainText("Shelter confirmed");
    await expect(about).toContainText("Synthetic County Animal Shelter");
    await expect(about).toContainText("Health records stay private");
    await expect(page.locator(".scb")).not.toContainText("Chicken");
    await expectNoOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: info.outputPath(`${width}-about.png`) });

    await page
      .getByRole("navigation", { name: "Book contents" })
      .getByRole("link", { name: "Front page" })
      .click();
    await expect(page).toHaveURL(/#front$/);
    const front = page.getByRole("region", { name: "Front page" });
    await expect(front).toContainText(
      "Exclusive Shelter Pet Discounts & Donations!",
    );
    await expect(front).toContainText("Donations coming soon");
    const featured = front.getByRole("article");
    await expect(featured).toContainText("Featured");
    await expect(featured).toContainText("as set by the business");
    // Dog offers first, so the dog groom leads the pet's book.
    await expect(featured).toContainText("Synthetic Grooming Co");
    await expect(
      featured.getByRole("link", { name: /Read the offer/ }),
    ).toHaveAttribute("href", couponPath(groom));
    // No placements this month: no Sponsored box.
    await expect(front.getByText("Sponsored", { exact: true })).toHaveCount(0);
    await expect(front).toContainText("New Pawtners this month");
    await expect(front).toContainText("Synthetic Pet Supply");
    await expectNoOverflow(page);
    await expectAccessible(page);
    await page.screenshot({
      path: info.outputPath(`${width}-front.png`),
      fullPage: true,
    });

    await page
      .getByRole("navigation", { name: "Book contents" })
      .getByRole("link", { name: "Offers" })
      .click();
    await expect(page).toHaveURL(/#offers$/);
    const booklet = page.getByRole("region", { name: "Offers" });
    await expect(booklet).toContainText("Dog offers first");
    // Species first, then kind order; the cat offer goes last, never hidden;
    // the everyone-else-only offer is not a ShelterCARD coupon.
    await expect(couponLinks(page)).toHaveCount(4);
    const hrefs = await couponLinks(page).evaluateAll((links) =>
      links.map((a) => a.getAttribute("href")),
    );
    expect(hrefs).toEqual([groom, exam, food, kitten].map(couponPath));
    await expect(booklet.locator(".scbCoupon").first()).toContainText(
      "Everyone else: 10% off",
    );
    await expect(booklet.locator(".scbCoupon").first()).toContainText(
      "ShelterCARD-only",
    );
    await booklet.getByRole("button", { name: "Food and supplies" }).click();
    await expect(couponLinks(page)).toHaveCount(1);
    await expect(couponLinks(page)).toHaveAttribute("href", couponPath(food));
    await booklet.getByRole("button", { name: "All" }).click();
    await expect(couponLinks(page)).toHaveCount(4);
    await expectNoOverflow(page);
    await expectAccessible(page);
    await page.screenshot({
      path: info.outputPath(`${width}-offers.png`),
      fullPage: true,
    });

    await couponLinks(page).first().click();
    await expect(page).toHaveURL(new RegExp(`${couponPath(groom)}$`));
  });
}

test("keyboard: contents, Next, arrow keys inside the book, and Back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/pets/${petId}/book`);
  const next = page.getByRole("link", { name: /^Next/ });
  await expect(next).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await next.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#about$/);
  await expect(page.getByText("Page 2 of 5")).toBeVisible();
  const contents = page.getByRole("navigation", { name: "Book contents" });
  await expect(
    contents.getByRole("link", { name: "About Biscuit" }),
  ).toHaveAttribute("aria-current", "page");

  // The turned-to page takes focus, so reading continues inside the book.
  await expect(
    page.getByRole("region", { name: "About Biscuit" }),
  ).toBeFocused();

  // Arrow keys turn pages only while focus is inside the book.
  await contents.getByRole("link", { name: "Cover", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/#about$/);
  await page.getByRole("region", { name: "About Biscuit" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/#front$/);
  await expect(page.getByRole("region", { name: "Front page" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/#about$/);
  await page.goBack();
  await expect(page).toHaveURL(/#front$/);
});

test("the page-turn runs only without reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/pets/${petId}/book#front`);
  const pageEl = page.locator(".scbPage").first();
  await expect(pageEl).toBeVisible();
  expect(
    await pageEl.evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
  // From 900px the book is a two-page spread.
  await expect(page.locator(".scbPage")).toHaveCount(2);
  await expect(page.getByText("Pages 3 and 4 of 5")).toBeVisible();

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  expect(
    await page
      .locator(".scbPage")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("scbTurn");
});

test("public Royal Oak book has no pet and matches the marketplace", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/royal-oak/book");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "The Royal Oak Offer Rewards Book",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Get your ShelterCARD" }),
  ).toHaveAttribute("href", "/participate/guardians");
  const contents = page.getByRole("navigation", { name: "Book contents" });
  await expect(contents.getByRole("link")).toHaveText([
    "Cover",
    "Front page",
    "Offers",
  ]);
  await expectAccessible(page);
  await page.screenshot({ path: info.outputPath("390-public-cover.png") });

  await contents.getByRole("link", { name: "Offers" }).click();
  const booklet = page.getByRole("region", { name: "Offers" });
  await expect(booklet.getByRole("button", { name: /^For / })).toHaveCount(0);
  // No species step: kind order and value only.
  await expect(couponLinks(page)).toHaveCount(4);
  const hrefs = await couponLinks(page).evaluateAll((links) =>
    links.map((a) => a.getAttribute("href")),
  );
  expect(hrefs).toEqual([kitten, groom, exam, food].map(couponPath));
  await expectAccessible(page);

  // Every coupon is also in /marketplace for the same data.
  await page.goto("/marketplace");
  for (const href of hrefs)
    await expect(page.locator(`a[href="${href}"]`).first()).toBeAttached();
});

test("book opens with no offers while the Royal Oak program is off", async ({
  page,
}) => {
  await page.route("**/rest/v1/rpc/public_community_programs", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/royal-oak/book");
  await page
    .getByRole("navigation", { name: "Book contents" })
    .getByRole("link", { name: "Offers" })
    .click();
  await expect(
    page.getByText("No ShelterCARD offers yet this month"),
  ).toBeVisible();
  await expectAccessible(page);
  await expectNoOverflow(page);
});

for (const width of [390, 1280]) {
  test(`back cover carries the certified adopted mark at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/pets/${petId}/book#back`);
    const back = page.getByRole("region", { name: "Back cover" });
    await expect(
      back.getByRole("img", {
        name: "Seal of certification: Certified Adopted Shelter Pet",
      }),
    ).toBeVisible();
    await expect(back).toContainText("Synthetic County Animal Shelter");
    await expect(back).toContainText("SC-6100-BOOK");
    await expectNoOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: info.outputPath(`${width}-back-cover.png`) });
    if (process.env.PERSONA_TOUR_DIR)
      await page.locator(".scbBook").screenshot({
        path: `${process.env.PERSONA_TOUR_DIR}/book-back-${width}.png`,
      });
  });
}

test("no back cover without a verified adoption", async ({ page }) => {
  await page.route("**/rest/v1/rpc/pawsport_view", (route) =>
    route.fulfill({ json: { ...view, edition: "standard" } }),
  );
  await page.goto(`/pets/${petId}/book#back`);
  const contents = page.getByRole("navigation", { name: "Book contents" });
  await expect(contents.getByRole("link", { name: "Offers" })).toBeVisible();
  await expect(contents.getByRole("link", { name: "Back cover" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("img", {
      name: "Seal of certification: Certified Adopted Shelter Pet",
    }),
  ).toHaveCount(0);
});
