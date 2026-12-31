// Issue 607: a business's monthly pledge statement and its payments, and the
// administrator following a payment. Intercepted backend, synthetic data only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  userId,
} from "./helpers/intercepted-harness";

const shots = process.env.CRM_SHOTS;
const shopId = "16000000-0000-4000-8000-000000000607";
const recipientId = "70000000-0000-4000-8000-000000000001";
const paymentId = "70000000-0000-4000-8000-000000000002";

type Calls = { name: string; args: Record<string, unknown> }[];

async function install(page: Page, role: string, member = "owner") {
  const calls: Calls = [];
  const steps = role === "platform_admin" ? ["paid_to_giving_partner"] : [];
  await page.addInitScript(() => localStorage.setItem("sp-qa-giving", "on"));
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").pop()!;
    const reply = async (body: unknown) => {
      await json(route, body);
      return true;
    };
    if (method === "GET") {
      if (name === "user_roles")
        return reply([{ role_code: role, user_id: userId }]);
      if (name === "organization_memberships")
        return reply([
          {
            organization_id: shopId,
            role: member,
            organizations: {
              id: shopId,
              public_name: "Main Street Pet Supply",
              organization_type_code: "pet_business",
              organization_type: "pet_business",
              status: "active",
            },
          },
        ]);
      if (name === "partner_giveback_payments")
        return reply(
          steps.length
            ? [
                {
                  id: paymentId,
                  partner_organization_id: shopId,
                  donation_recipient_id: recipientId,
                  amount_minor: 4500,
                  paid_on: "2026-12-05",
                  evidence_reference: "Transfer 118",
                  partner_giveback_payment_events: steps.map((s, i) => ({
                    id: i + 1,
                    event_type: s,
                  })),
                },
              ]
            : [],
        );
      return path.startsWith("/rest/v1/") ? reply([]) : false;
    }
    if (method !== "POST" || !path.includes("/rpc/")) return false;
    const args = route.request().postDataJSON() ?? {};
    calls.push({ name, args });
    switch (name) {
      case "partner_giveback_statement":
      case "giveback_settlement_report":
        return reply([
          {
            partner_organization_id: shopId,
            partner_name: "Main Street Pet Supply",
            donation_recipient_id: recipientId,
            recipient_name: "Synthetic Civic Foundation",
            recipient_designation: "for the synthetic city shelter",
            statement_month: args.p_month,
            accrued_minor: 4000,
            carried_in_minor: 500,
            statement_minor: 4500,
            settlement_status: "due",
            due_on: "2027-01-10",
            paid_minor: steps.length ? 4500 : 0,
            outstanding_minor: steps.length ? 0 : 4500,
            currency_code: "USD",
          },
        ]);
      case "partner_giveback_totals":
        return reply({
          pledged_minor: 4500,
          paid_to_giving_partner_minor: steps.length ? 4500 : 0,
          confirmed_minor: 0,
        });
      case "record_giveback_payment":
        steps.push("paid_to_giving_partner");
        return reply(paymentId);
      case "advance_giveback_payment":
        steps.push(String(args.p_event));
        return reply(steps.length);
    }
    return reply([]);
  });
  return calls;
}

async function sound(page: Page, include: string) {
  const audit = await new AxeBuilder({ page })
    .include(include)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    audit.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
    ),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`a business records a pledge payment at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page, "partner_admin");
    await page.goto("/business/reports");
    const statement = page.getByRole("region", {
      name: "Shelter pledge statement",
    });
    await statement.getByLabel("Statement month").fill("2026-11");
    await expect(statement.getByText(/^Due Jan 10, 2027/)).toBeVisible();
    await expect(statement.getByText("$45").first()).toBeVisible();
    await statement.getByRole("button", { name: /^Record a payment/ }).click();
    const form = statement.getByRole("form");
    await expect(form.getByLabel("Amount paid")).toHaveValue("45.00");
    await form.getByLabel("Amount paid").fill("46");
    await form.getByRole("button", { name: "Save payment" }).click();
    await expect(form.getByText(/more than what is still owed/)).toBeVisible();
    expect(calls.some((c) => c.name === "record_giveback_payment")).toBe(false);
    await sound(page, ".pledgeStatement");
    if (shots)
      await page.screenshot({
        path: `${shots}/statement-${width}.png`,
        fullPage: true,
      });
    await form.getByLabel("Amount paid").fill("45");
    await form.getByLabel("Paid on").fill("2026-12-05");
    await form.getByLabel("Receipt or transfer number").fill("Transfer 118");
    await form.getByRole("button", { name: "Save payment" }).click();
    await expect(statement.getByText("The payment is recorded.")).toBeVisible();
    await expect(statement.getByText("Nothing is owed.")).toBeVisible();
    await expect(statement.getByText(/Transfer 118/)).toBeVisible();
    expect(
      calls.find((c) => c.name === "record_giveback_payment")?.args,
    ).toEqual({
      p_organization_id: shopId,
      p_payment: {
        donation_recipient_id: recipientId,
        statement_month: "2026-11-01",
        amount_minor: "4500",
        paid_on: "2026-12-05",
        evidence_reference: "Transfer 118",
      },
    });
    await sound(page, ".pledgeStatement");
  });

  test(`an administrator follows a payment at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page, "platform_admin");
    await page.goto("/administration?page=reports");
    await page.getByRole("button", { name: /^Mark as sent on/ }).click();
    await page.getByLabel("Proof or reason").fill("Every.org receipt 5");
    await page.getByRole("button", { name: "Mark as sent on" }).click();
    await expect(page.getByText("Marked as sent on.")).toBeVisible();
    await page.getByRole("button", { name: /^Mark as received/ }).click();
    await page.getByLabel("Proof or reason").fill("Email of December 9");
    await sound(page, ".adminTool");
    if (shots)
      await page.screenshot({
        path: `${shots}/settlement-${width}.png`,
        fullPage: true,
      });
    await page.getByRole("button", { name: "Mark as received" }).click();
    await expect(
      page.getByText("Received, confirmed by the charity"),
    ).toBeVisible();
    // A confirmed payment is final.
    await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
    expect(
      calls.filter((c) => c.name === "advance_giveback_payment")[1].args,
    ).toEqual({
      p_payment_id: paymentId,
      p_event: "confirmed_by_recipient",
      p_note: "Email of December 9",
      p_evidence_reference: "Email of December 9",
    });
  });
}

test("a publisher reads the statement and can't record a payment", async ({
  page,
}) => {
  await install(page, "partner_admin", "publisher");
  await page.goto("/business/reports");
  const statement = page.getByRole("region", {
    name: "Shelter pledge statement",
  });
  await statement.getByLabel("Statement month").fill("2026-11");
  await expect(statement.getByText(/^Due Jan 10, 2027/)).toBeVisible();
  await expect(
    statement.getByRole("button", { name: /^Record a payment/ }),
  ).toHaveCount(0);
});
