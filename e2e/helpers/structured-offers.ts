import { expect, type Page } from "@playwright/test";
import type { MarketSide } from "../../src/lib/business-catalog";

export const offerSideLabels: Record<MarketSide, string> = {
  pets: "Pet care and products",
  people: "Something for the person",
};

/** Continue, or Confirm and continue on step 4 of the Reward builder. */
export function continueOffer(page: Page) {
  return page
    .getByRole("button", { name: /^(Continue|Confirm and continue)$/ })
    .click();
}

export async function offerStep(page: Page) {
  const text = await page.getByText(/^Step \d of 6/).textContent();
  return Number(/Step (\d)/.exec(text ?? "")?.[1] ?? 0);
}

/** Continue (saving each step) until the builder shows step `number`. */
export async function goToOfferStep(page: Page, number: number) {
  for (let step = await offerStep(page); step < number;) {
    await continueOffer(page);
    await expect.poll(() => offerStep(page)).toBeGreaterThan(step);
    step = await offerStep(page);
  }
  expect(await offerStep(page)).toBe(number);
}

/** Back, without saving, until the builder shows step `number`. */
export async function backToOfferStep(page: Page, number: number) {
  for (let step = await offerStep(page); step > number;) {
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect.poll(() => offerStep(page)).toBeLessThan(step);
    step = await offerStep(page);
  }
}

/**
 * Walks Reward builder steps 1 to 4 for a whole-catalog percent reward and
 * stops on step 4 with the terms filled. Each Continue saves the draft.
 */
export async function fillStructuredOffer(
  page: Page,
  {
    side,
    title,
    terms,
    start,
  }: {
    side: MarketSide;
    title: string;
    terms: string;
    start?: string;
  },
) {
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await page.getByRole("radio", { name: offerSideLabels[side] }).check();
  await page.getByRole("radio", { name: "Everything I sell" }).check();
  await goToOfferStep(page, 2);
  await page.getByRole("radio", { name: "% off" }).check();
  await page.getByLabel("Shelter pet Guardian discount (%)").fill("20");
  await page.getByLabel("Everyone else discount (%)").fill("10");
  await page.getByLabel("Offer title").fill(title);
  await page
    .getByRole("textbox", { name: "Summary", exact: true })
    .fill("A test-only business offer.");
  await page.locator('input[name="standardPrice"]').fill("45.00");
  await goToOfferStep(page, 3);
  if (start) {
    await page
      .getByRole("group", { name: "When does it start?" })
      .getByRole("radio", { name: "On a date" })
      .check();
    await page.getByLabel("Start date and time").fill(start);
  }
  await page
    .getByRole("group", { name: "When does it end?" })
    .getByRole("radio", { name: "No expiration" })
    .check();
  await goToOfferStep(page, 4);
  await page.getByRole("textbox", { name: "Merchant terms" }).fill(terms);
  if (side === "pets") {
    await page
      .getByLabel("Redemption instructions", { exact: true })
      .fill("Show the private code at checkout.");
  }
}

export async function openOfferOptions(page: Page) {
  await goToOfferStep(page, 6);
  const summary = page.getByText("More options", { exact: true });
  const details = summary.locator("..");
  if ((await details.getAttribute("open")) === null) await summary.click();
}

/** Saves the remaining steps and opens Review with the server preview. */
export async function saveStructuredOffer(page: Page) {
  await goToOfferStep(page, 6);
  const save = page.getByRole("button", { name: "Save and preview" });
  if (await save.isVisible()) await save.click();
  const preview = page.getByRole("region", { name: "Offer preview" });
  await expect(preview).toBeVisible();
  return preview;
}

export async function publishStructuredOffer(page: Page, scheduled = false) {
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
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
