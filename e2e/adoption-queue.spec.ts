// Issue 607: the administrator's waiting counts and adoption confirmations.
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { APP_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

const shots = process.env.ADOPTION_QUEUE_SHOTS;
const requestId = "36000000-0000-4000-8000-000000000607";
const waiting = {
  request_id: requestId,
  pet_name: "Biscuit",
  guardian_name: "Synthetic Guardian",
  guardian_email: "guardian@example.invalid",
  shelter_name: "Synthetic Royal Oak Animal Shelter",
  shelter_contact_name: "Pat Sample",
  shelter_email: "adoptions@shelter.example.invalid",
  shelter_phone: "248-555-0100",
  shelter_website: "https://shelter.example.invalid/",
  approximate_adoption_date: "2026-11-01",
  requested_at: "2026-01-05T12:00:00Z",
  request_status: "submitted",
  contacted_at: null,
  contact_method: null,
  contact_note: null,
  reply_review_pending: false,
  evidence_review_pending: true,
};

test.beforeEach(requireInterceptedConfig);
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe(APP_ORIGIN);
  resetBlocked();
  await blockEverythingElse(page);
});

test("an administrator sees who is waiting and records a shelter contact", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const recorded: Record<string, unknown>[] = [];
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (name === "user_roles") {
      await json(route, [{ role_code: "platform_admin" }]);
      return true;
    }
    if (name === "platform_adoption_confirmations") {
      await json(route, [
        recorded.length
          ? {
              ...waiting,
              contacted_at: "2026-01-06T15:00:00Z",
              contact_method: "phone",
              contact_note: "Left a message",
            }
          : waiting,
      ]);
      return true;
    }
    if (name === "platform_record_shelter_contact") {
      recorded.push(route.request().postDataJSON());
      await json(route, null);
      return true;
    }
    if (
      method === "GET" &&
      [
        "support_tickets",
        "pet_death_records",
        "adoption_evidence_reviews",
        "shelter_confirmation_reviews",
        "contribution_ledger",
        "store_requests",
      ].includes(name)
    ) {
      await json(route, []);
      return true;
    }
    return false;
  });
  await page.goto("/administration");

  const counts = page.getByRole("navigation", { name: "Waiting on you" });
  await expect(
    counts.getByRole("link", { name: "1 adoption confirmation" }),
  ).toHaveAttribute("href", "#adoption-confirmations");
  await expect(
    counts.getByRole("link", { name: "0 held offers" }),
  ).toBeVisible();

  const list = page.getByRole("region", { name: "Adoption confirmations" });
  await expect(list).toContainText("Synthetic Royal Oak Animal Shelter");
  await expect(list).toContainText(/Waiting \d+ days/);
  await expect(
    list.getByRole("link", { name: "Review the adoption papers" }),
  ).toHaveAttribute("href", "#adoption-review-queue");

  await list
    .getByRole("button", { name: "Record shelter contact: Biscuit" })
    .click();
  await expect(list.getByLabel("How")).toBeFocused();
  await list.getByLabel("How").selectOption("phone");
  await list.getByLabel("Note (optional)").fill("Left a message");
  if (shots)
    await page.screenshot({
      path: `${shots}/administration-record-390.png`,
      fullPage: true,
    });
  await list.getByRole("button", { name: "Save contact" }).click();

  await expect(list.getByText("Contact recorded for Biscuit.")).toBeVisible();
  await expect(list).toContainText("Left a message");
  expect(recorded).toMatchObject([
    { p_request_id: requestId, p_method: "phone", p_note: "Left a message" },
  ]);

  const audit = await new AxeBuilder({ page })
    .include('section[aria-labelledby="adoption-confirmations"]')
    .include(".waitingCounts")
    .analyze();
  expect(audit.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  if (shots) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${shots}/administration-390.png` });
    await list.screenshot({ path: `${shots}/adoption-list-390.png` });
  }
  expect(blocked).toEqual([]);
});
