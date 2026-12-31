import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// #607 S4: the adopter opens the shelter's invitation, joins or signs in
// without losing it, then accepts or declines. Every backend call is answered
// here; runs only under e2e/intercepted.config.ts.

const token = "a1".repeat(32);
const petId = "40000000-0000-4000-8000-000000000607";
const preview = {
  availability: "open",
  shelter_name: "Fern Animal Shelter",
  pet_name: "Biscuit",
  species: "dog",
  breed: "Beagle",
  sex: "female",
  adoption_date: "2026-12-20",
  expires_at: "2027-01-20T00:00:00Z",
  link_candidate_pet_ids: [] as string[],
};

async function install(
  page: Page,
  availability = "open",
  accepted: Record<string, unknown> = { result: "accepted", pet_id: petId },
) {
  const calls: { rpc: string; body: unknown }[] = [];
  await mockBackend(page, async (route, path) => {
    const rpc = path.split("/rpc/")[1];
    if (!rpc?.endsWith("_adoption_activation")) return false;
    calls.push({ rpc, body: route.request().postDataJSON() });
    await json(
      route,
      rpc === "preview_adoption_activation"
        ? [{ ...preview, availability }]
        : rpc === "decline_adoption_activation"
          ? [{ result: "declined" }]
          : [accepted],
    );
    return true;
  });
  return calls;
}

async function checkPage(page: Page, width: number, name: string) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  const evidence = process.env.ADOPTION_INVITE_EVIDENCE_DIR;
  if (evidence)
    await page.screenshot({
      path: `${evidence}/${name}-${width}.png`,
      fullPage: true,
    });
}

test.describe("adoption invitation (#607 S4)", () => {
  test.beforeEach(requireInterceptedConfig);
  test.beforeEach(async ({ page }) => {
    resetBlocked();
    await blockEverythingElse(page);
  });

  for (const width of [390, 768, 1280]) {
    test(`signed out keeps the invitation at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/adopted/invite#token=${token}`);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Your shelter invited you",
        }),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/adopted\/invite$/);
      await checkPage(page, width, "signed-out");
      await page.getByRole("link", { name: "Join free" }).click();
      await expect(page).toHaveURL(
        /\/register\?type=guardian&next=%2Fadopted%2Finvite$/,
      );
      // Coming back without the link, the invitation is still there.
      await page.goto("/adopted/invite");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Your shelter invited you",
        }),
      ).toBeVisible();
    });

    test(`signed in accepts the pet at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const calls = await install(page);
      await page.goto(`/adopted/invite#token=${token}`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Is Biscuit your pet?" }),
      ).toBeVisible();
      await expect(page.locator("main .sp-btn--primary")).toHaveCount(1);
      await checkPage(page, width, "preview");
      await page.getByRole("button", { name: "Yes, add Biscuit" }).click();
      await expect(page).toHaveURL(new RegExp(`/pets/${petId}/book$`));
      expect(calls.find((c) => c.rpc.startsWith("accept"))?.body).toEqual({
        p_token: token,
      });
      // The pet's book makes its own reads, which this spec does not answer.
      resetBlocked();
    });
  }

  test("declining asks first and adds nothing", async ({ page }) => {
    const calls = await install(page);
    await page.goto(`/adopted/invite#token=${token}`);
    await page.getByRole("button", { name: "This isn’t my pet" }).click();
    expect(calls.map((c) => c.rpc)).not.toContain(
      "decline_adoption_activation",
    );
    await page.getByRole("button", { name: "Yes, this isn’t my pet" }).click();
    await expect(
      page.getByRole("heading", { name: "Thanks for letting us know" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => localStorage.getItem("sp-adoption-invite")),
    ).toBeNull();
    expect(blocked).toEqual([]);
  });

  test("an expired invitation says so", async ({ page }) => {
    await install(page, "expired");
    await page.goto(`/adopted/invite#token=${token}`);
    await expect(
      page.getByRole("heading", { name: "This invitation has expired" }),
    ).toBeVisible();
    expect(blocked).toEqual([]);
  });

  test("an acceptance that needs a review says so", async ({ page }) => {
    await install(page, "open", {
      result: "conflict",
      pet_id: null,
      conflict_reason: "email_mismatch",
    });
    await page.goto(`/adopted/invite#token=${token}`);
    await page.getByRole("button", { name: "Yes, add Biscuit" }).click();
    await expect(
      page.getByRole("heading", { name: "We need to check this one" }),
    ).toBeVisible();
  });

  for (const width of [390, 1280]) {
    test(`email can be stopped signed out at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const bodies: unknown[] = [];
      await mockBackend(page, async (route, path) => {
        if (!path.endsWith("/rpc/stop_adoption_invitation_email")) return false;
        bodies.push(route.request().postDataJSON());
        await json(route, "stopped");
        return true;
      });
      await page.goto(`/adopted/stop-email#token=${token}`);
      const stop = page.getByRole("button", { name: "Stop emailing me" });
      await expect(stop).toBeVisible();
      expect(bodies).toEqual([]);
      // The page drops the token just after it first renders.
      await expect(page).not.toHaveURL(new RegExp(token));
      await checkPage(page, width, "stop-email");
      await stop.click();
      await expect(
        page.getByRole("heading", { name: "You’re off the list" }),
      ).toBeVisible();
      expect(bodies).toEqual([{ p_token: token }]);
    });
  }
});
