import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// ShelterCARD card S1 (#699, #610 P1): /pets/:petId/card renders the locked
// card from pawsport_view. Synthetic record; six redeemed offers fill six
// punches, the fifth in violet. Screenshots go to PERSONA_TOUR_DIR/sheltercard
// when it is set, so the PR's CI run keeps them for design review.
const petId = "10000000-0000-4000-8000-000000000699";
const photo = fileURLToPath(
  new URL("../public/images/placeholder/guardian-hero.webp", import.meta.url),
);
const tourDir = process.env.PERSONA_TOUR_DIR
  ? join(process.env.PERSONA_TOUR_DIR, "sheltercard")
  : undefined;

const redeemedClaims = Array.from({ length: 6 }, (_, i) => ({
  claim_id: `c${i + 1}`,
  claim_code: `SPX-00${i + 1}-AAA`,
  business_name: "Synthetic Pet Supply",
  benefit: { kind: "percent_off", percent_bps: 1000 },
  tier_applied: "certified",
  claimed_at: "2026-11-12T15:00:00Z",
  available_until: null,
  redeemed_at: "2026-11-15T15:00:00Z",
  display_state: "redeemed",
}));

function view(status: "active" | "revoked" | "none") {
  return {
    pet_id: petId,
    edition: status === "none" ? "standard" : "certified",
    issued_on: "2026-11-08",
    pawsport_number: "SP0001847",
    identity: {
      name: "Biscuit",
      species: "dog",
      breed: "Weimaraner mix",
      photo_path: "synthetic/biscuit.webp",
    },
    certification:
      status === "none"
        ? null
        : {
            code: "SC-4F7A-21QX",
            issued_at: "2026-11-08T15:00:00Z",
            shelter_name: "Synthetic County Animal Shelter",
            status,
          },
    offers: {
      summary: { open_claims: 0, redeemed: 6 },
      claims: redeemedClaims,
    },
  };
}

const shelterOrg = "20000000-0000-4000-8000-000000000699";
const listingId = "30000000-0000-4000-8000-000000000699";
const listing = {
  listing_id: listingId,
  display_name: "Synthetic County Animal Shelter",
  listing_status: "claimed",
  organization_id: shelterOrg,
  organization_type_code: "shelter",
  is_participating: true,
  total_count: 1,
  shelter_count: 1,
  rescue_count: 0,
};

async function install(
  page: Page,
  status: "active" | "revoked" | "none",
  shelterPage: "published" | "unpublished" = "unpublished",
  listings: (typeof listing)[] = [listing],
) {
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    if (method === "GET" && path === "/rest/v1/pawsport_certificates") {
      await json(route, {
        shelter_organization_id: shelterOrg,
        shelter_name: listing.display_name,
      });
      return true;
    }
    if (path === "/rest/v1/rpc/public_directory_listings") {
      await json(route, listings);
      return true;
    }
    if (path === "/rest/v1/rpc/public_directory_listing") {
      await json(route, [listing]);
      return true;
    }
    if (path === "/rest/v1/rpc/public_directory_listing_page") {
      await json(
        route,
        shelterPage === "published"
          ? [{ content: {}, published_at: "2026-12-01T00:00:00Z" }]
          : [],
      );
      return true;
    }
    if (method === "POST" && path === "/rest/v1/rpc/pawsport_view") {
      expect(route.request().postDataJSON()).toEqual({ p_pet_id: petId });
      await json(route, view(status));
      return true;
    }
    // The pet page lists current offers; none are live here.
    if (
      method === "POST" &&
      path === "/rest/v1/rpc/public_community_programs"
    ) {
      await json(route, []);
      return true;
    }
    if (
      method === "POST" &&
      path.startsWith("/storage/v1/object/sign/pet-photos/")
    ) {
      await json(route, {
        signedURL: "/object/sign/pet-photos/synthetic/biscuit.webp?token=t",
      });
      return true;
    }
    if (
      method === "GET" &&
      path.startsWith("/storage/v1/object/sign/pet-photos/")
    ) {
      await route.fulfill({ path: photo, contentType: "image/webp" });
      return true;
    }
    if (method === "GET" && path === "/rest/v1/profiles") {
      await json(route, { full_name: "Alex Rivera" });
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

async function shoot(page: Page, name: string, outputPath: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: outputPath, fullPage: true });
  if (tourDir) {
    mkdirSync(tourDir, { recursive: true });
    await page.screenshot({ path: join(tourDir, name), fullPage: true });
  }
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768] as const) {
  test(`at ${width}px one face shows and the keyboard flips it`, async ({
    page,
  }, info) => {
    await install(page, "active");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/pets/${petId}/card`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Biscuit’s ShelterCARD" }),
    ).toBeVisible();

    const front = page.getByRole("region", {
      name: "Biscuit’s ShelterCARD, front",
    });
    const back = page.getByRole("region", {
      name: "Biscuit’s ShelterCARD, back",
    });
    await expect(front).toBeVisible();
    await expect(back).toBeHidden();
    await expect(front).toContainText("Adopted from");
    await expect(front).toContainText("Synthetic County Animal Shelter");
    await expect(
      front.getByRole("img", { name: /^6 of 10 punches\./ }),
    ).toBeVisible();
    await expect(front.locator(".scPunch--filled")).toHaveCount(5);
    await expect(front.locator(".scPunch--milestone")).toHaveCount(1);

    // The card never makes the page scroll sideways.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await shoot(page, `card-${width}-front.png`, info.outputPath("front.png"));

    const flip = page.getByRole("button", { name: "Show the back" });
    await expect(flip).toHaveAttribute("aria-pressed", "false");
    await flip.focus();
    await page.keyboard.press("Enter");
    await expect(flip).toHaveAttribute("aria-pressed", "true");
    await expect(back).toBeVisible();
    await expect(front).toBeHidden();
    await expect(
      back.getByRole("img", {
        name: "Seal of certification: Certified Adopted Shelter Pet",
      }),
    ).toBeVisible();
    await expect(back).toContainText("Alex Rivera");
    await expect(back).toContainText("SC-4F7A-21QX");
    await expect(back).toContainText("Dog, weimaraner mix");
    await expect(back.locator("img[alt='Photo of Biscuit']")).toBeVisible();
    await shoot(page, `card-${width}-back.png`, info.outputPath("back.png"));

    await page.keyboard.press("Space");
    await expect(flip).toHaveAttribute("aria-pressed", "false");
    await expect(front).toBeVisible();
  });
}

test("at 1280px both faces show side by side and pass axe", async ({
  page,
}, info) => {
  await install(page, "active");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/pets/${petId}/card`);
  const front = page.getByRole("region", {
    name: "Biscuit’s ShelterCARD, front",
  });
  const back = page.getByRole("region", {
    name: "Biscuit’s ShelterCARD, back",
  });
  await expect(front).toBeVisible();
  await expect(back).toBeVisible();
  await expect(page.getByRole("button", { name: "Show the back" })).toHaveCount(
    0,
  );
  const [f, b] = [await front.boundingBox(), await back.boundingBox()];
  expect(f && b && Math.abs(f.y - b.y) < 2 && b.x > f.x).toBe(true);

  const qr = back.locator("svg.scQr");
  await expect(qr).toHaveAttribute("data-qr-value", /\/verify\/SC-4F7A-21QX$/);
  await expect(back.locator("img[alt='Photo of Biscuit']")).toBeVisible();
  await expect(page.getByText("6 of 10 punches")).toHaveCount(2);
  await expect(
    page.getByRole("link", { name: "Open Biscuit’s Offer Rewards Book" }),
  ).toHaveAttribute("href", `/pets/${petId}/book`);
  await expect(
    page.getByRole("link", { name: "Open the page a scan shows" }),
  ).toHaveAttribute("href", "/verify/SC-4F7A-21QX");
  // A 2026 account is a founding Guardian.
  await expect(
    front.getByRole("img", { name: "Founding Guardian 2027" }),
  ).toBeVisible();
  await shoot(page, "card-1280.png", info.outputPath("both.png"));

  const axe = await new AxeBuilder({ page }).include(".scPage").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test("reduced motion shows the card without the flip animation", async ({
  page,
}) => {
  await install(page, "active");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/pets/${petId}/card`);
  const card = page.locator(".scFront");
  await expect(card).toBeVisible();
  const duration = await card.evaluate(
    (el) => getComputedStyle(el).animationDuration,
  );
  expect(["0s", "0ms"]).toContain(duration);
});

test("a pending adoption shows a notice instead of a card", async ({
  page,
}) => {
  await install(page, "none");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/pets/${petId}/card`);
  await expect(page.getByText("Waiting for the shelter")).toBeVisible();
  await expect(page.getByTestId("sheltercard")).toHaveCount(0);
});

test("a withdrawn adoption shows a paused notice instead of a card", async ({
  page,
}) => {
  await install(page, "revoked");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/pets/${petId}/card`);
  await expect(page.getByText("This ShelterCARD is paused")).toBeVisible();
  await expect(page.getByTestId("sheltercard")).toHaveCount(0);
});

for (const width of [390, 820, 1280] as const) {
  for (const shelterPage of ["published", "unpublished"] as const) {
    test(`at ${width}px the shelter strip with a ${shelterPage} page`, async ({
      page,
    }, info) => {
      await install(page, "active", shelterPage);
      await page.setViewportSize({ width, height: 900 });
      const read = page.waitForResponse((r) =>
        r.url().includes("public_directory_listing_page"),
      );
      await page.goto(`/pets/${petId}/card`);
      if (width < 900)
        await page.getByRole("button", { name: "Show the back" }).click();
      const back = page.getByRole("region", {
        name: "Biscuit’s ShelterCARD, back",
      });
      await expect(back).toContainText("Synthetic County Animal Shelter");
      await read;
      const link = back.getByRole("link", {
        name: /Synthetic County Animal Shelter/,
      });
      if (shelterPage === "published") {
        await expect(link).toHaveAttribute(
          "href",
          new RegExp(`listing=${listingId}$`),
        );
        const results = await new AxeBuilder({ page })
          .include(".scBack__shelter--link")
          .analyze();
        expect(results.violations).toEqual([]);
      } else {
        await expect(link).toHaveCount(0);
        await expect(back).not.toContainText("volunteer or donate");
      }
      await shoot(
        page,
        `strip-${shelterPage}-${width}.png`,
        info.outputPath(`strip-${shelterPage}-${width}.png`),
      );
      if (shelterPage === "published") {
        await link.focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`listing=${listingId}`));
      }
    });
  }
}

// Two shelters can share a name. Only the listing of the organization that
// confirmed the adoption may be linked.
const namesake = {
  ...listing,
  listing_id: "30000000-0000-4000-8000-000000000700",
  organization_id: "20000000-0000-4000-8000-000000000700",
};

for (const [title, listings, linked] of [
  ["a namesake listed first is skipped", [namesake, listing], true],
  ["a namesake alone gets no link", [namesake], false],
] as const) {
  test(`shelter strip: ${title}`, async ({ page }) => {
    await install(page, "active", "published", [...listings]);
    await page.setViewportSize({ width: 1280, height: 900 });
    const read = page.waitForResponse((r) =>
      r.url().includes(linked ? "listing_page" : "public_directory_listings"),
    );
    await page.goto(`/pets/${petId}/card`);
    await read;
    const links = page
      .getByRole("region", { name: "Biscuit’s ShelterCARD, back" })
      .getByRole("link", { name: /Synthetic County Animal Shelter/ });
    if (linked)
      await expect(links).toHaveAttribute(
        "href",
        new RegExp(`listing=${listingId}$`),
      );
    else await expect(links).toHaveCount(0);
  });
}

test("the card's shelter strip text meets 7:1", async ({ page }) => {
  await install(page, "active");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/pets/${petId}/card`);
  await expect(page.getByTestId("sheltercard")).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include(".scBack__strip")
    .withRules(["color-contrast-enhanced"])
    .analyze();
  expect(results.violations).toEqual([]);
});
