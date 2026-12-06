import { expect, type Page } from "@playwright/test";
import type { MarketSide } from "../../src/lib/business-catalog";

export async function fillStructuredOffer(
  page: Page,
  { side, title, terms }: { side: MarketSide; title: string; terms: string },
) {
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await page.getByRole("combobox", { name: "Market side" }).selectOption(side);
  await page.getByLabel("Offer scope").selectOption("all");
  await page.getByRole("radio", { name: "No expiration" }).check();
  await page.getByLabel("Reward form").selectOption("greater_value");
  await page.getByLabel("Benefit type").selectOption("percent_off");
  await page.getByLabel("Standard discount (%)").fill("10");
  await page.getByLabel("Certified discount (%)").fill("20");
  await page.getByLabel("Offer title").fill(title);
  await page
    .getByRole("textbox", { name: "Summary", exact: true })
    .fill("A test-only business offer.");
  await page.getByRole("textbox", { name: "Merchant terms" }).fill(terms);
  if (side === "pets") {
    await page
      .getByLabel("Redemption instructions", { exact: true })
      .fill("Show the private code at checkout.");
  }
}

export async function saveStructuredOffer(page: Page) {
  await page.getByRole("button", { name: "Save and preview" }).click();
  const preview = page.getByRole("region", { name: "Offer preview" });
  await expect(preview).toBeVisible();
  return preview;
}

export async function publishStructuredOffer(page: Page, scheduled = false) {
  const preview = page.getByRole("region", { name: "Offer preview" });
  await preview
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await preview
    .getByRole("button", { name: /Publish (offer|changes)/ })
    .click();
  await expect(
    page.getByRole("heading", {
      name: scheduled ? "Offer scheduled" : "Offer published",
    }),
  ).toBeVisible();
}

export function managedOfferRow(page: Page, title: string) {
  return page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: title, exact: true }),
  });
}

export function publicOfferCard(page: Page, title: string) {
  return page.getByRole("article").filter({
    has: page.getByRole("link", { name: title, exact: true }),
  });
}
