// Issue 252 audit P1 gaps: organization managers decide access requests on the
// dashboard; platform admins decide access requests and work Store requests
// under Administration. Intercepted backend, synthetic data only.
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
import { openFold } from "./helpers/phone-folds";

const org = {
  id: "16000000-0000-4000-8000-000000000252",
  name: "Main Street Pet Supply",
};
const joinRequest = {
  id: "1b000000-0000-4000-8000-000000000001",
  organization_id: org.id,
  organization_name: org.name,
  request_type: "membership",
  requester_name: "Synthetic Requester With A Long Name",
  requester_email: null,
  reason: "Requested during partner onboarding.",
  created_at: "2026-12-15T15:00:00Z",
};
const claimRequest = {
  ...joinRequest,
  id: "1b000000-0000-4000-8000-000000000002",
  request_type: "ownership_claim",
  requester_name: "Synthetic Claimant",
  requester_email: "claimant@example.invalid",
  reason: "Ownership claim submitted during partner onboarding.",
};
const storeRows = [
  {
    id: "1c000000-0000-4000-8000-000000000002",
    status: "new",
    product_slug_snapshot: "sticker-pack",
    quantity: 2,
    requested_size: null,
    requester_name: "Newest Requester",
    requester_email: "newest@example.invalid",
    requester_phone: "248-555-0100",
    notes: "Two packs for the front desk, please.",
    created_at: "2026-12-16T12:00:00Z",
    cancelled_by_requester_at: null,
    store_products: { name: "ShelterPawtners sticker pack" },
  },
  {
    id: "1c000000-0000-4000-8000-000000000001",
    status: "contacted",
    product_slug_snapshot: "tee",
    quantity: 1,
    requested_size: "L",
    requester_name: "Earlier Requester",
    requester_email: "earlier@example.invalid",
    requester_phone: null,
    notes: null,
    created_at: "2026-12-10T12:00:00Z",
    cancelled_by_requester_at: null,
    store_products: { name: "ShelterPawtners tee" },
  },
];

type Call = { name: string; args: unknown; search?: string };

async function install(
  page: Page,
  role: string,
  {
    queue = [joinRequest],
    decideError = "",
  }: { queue?: unknown[]; decideError?: string } = {},
) {
  const calls: Call[] = [];
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    const url = new URL(route.request().url());
    if (name === "user_roles") {
      calls.push({ name, args: null, search: url.search });
      await json(route, [{ role_code: role }]);
      return true;
    }
    if (method === "GET" && name === "organization_memberships") {
      await json(route, [
        {
          organization_id: org.id,
          role: "owner",
          organizations: {
            id: org.id,
            public_name: org.name,
            organization_type: "pet_business",
            organization_type_code: "pet_business",
            status: "active",
          },
        },
      ]);
      return true;
    }
    if (method === "GET" && name === "store_requests") {
      calls.push({ name, args: null, search: url.search });
      const open = url.searchParams.get("status") === "in.(new,contacted)";
      await json(
        route,
        open
          ? storeRows
          : [
              ...storeRows,
              { ...storeRows[1], id: "done", status: "fulfilled" },
            ],
      );
      return true;
    }
    if (method === "POST" && path.startsWith("/rest/v1/rpc/")) {
      const args = route.request().postDataJSON();
      calls.push({ name, args });
      if (name === "organization_access_request_queue") {
        await json(route, queue);
        return true;
      }
      if (name === "decide_organization_access_request") {
        if (decideError)
          await json(route, { code: "P0001", message: decideError }, 400);
        else
          await json(route, [
            {
              status: args.p_decision === "approve" ? "approved" : "declined",
              membership_role:
                args.p_decision === "approve" ? args.p_role : null,
            },
          ]);
        return true;
      }
      if (name === "set_store_request_status") {
        const row = storeRows.find((r) => r.id === args.p_request_id);
        await json(route, { ...row, status: args.p_status });
        return true;
      }
      await json(route, []);
      return true;
    }
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    return false;
  });
  return calls;
}

async function expectAccessible(page: Page, scope: string) {
  const axe = await new AxeBuilder({ page })
    .include(scope)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    axe.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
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

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`an organization manager approves an access request by keyboard at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const calls = await install(page, "partner_admin");
    await page.goto("/dashboard");
    const panel = page.getByRole("region", { name: "Access requests" });
    await expect(panel).toContainText(joinRequest.requester_name);
    await expect(panel).toContainText("Membership");
    await expect(panel).toContainText("Dec 15, 2026");
    await expectAccessible(page, "#access-requests-manager");
    await expectNoOverflow(page);
    await panel.screenshot({
      path: info.outputPath(`access-requests-manager-${width}.png`),
    });

    const select = panel.getByLabel("Access if approved");
    await select.focus();
    await select.selectOption("publisher");
    await page.keyboard.press("Tab");
    await expect(
      panel.getByRole("button", { name: /^Approve Synthetic Requester/ }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("status")).toHaveText(
      `${joinRequest.requester_name} now has publisher access to ${org.name}.`,
    );
    await expect(panel.getByRole("listitem")).toHaveCount(0);
    expect(
      calls.find((c) => c.name === "decide_organization_access_request")?.args,
    ).toEqual({
      p_request_id: joinRequest.id,
      p_decision: "approve",
      p_role: "publisher",
    });
  });

  test(`a platform admin works the Store request queue by keyboard at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const calls = await install(page, "platform_admin", {
      queue: [claimRequest, joinRequest],
    });
    // A link saved before Access had its own page still opens it.
    await page.goto("/administration#access-requests-admin");

    const access = page.getByRole("region", { name: "Access requests" });
    await expect(access).toContainText("Ownership claim");
    await expect(access).toContainText("claimant@example.invalid");
    await expect(access).toContainText(
      "Approving makes them an owner of this organization.",
    );
    await expect(
      page.locator("section:has(#access-requests-admin)"),
    ).toBeVisible();
    await expectAccessible(page, "section:has(#access-requests-admin)");
    await openFold(page, "menu");
    await page
      .getByRole("navigation", { name: "Administration pages" })
      .getByRole("button", { name: "Store" })
      .click();

    const store = page.getByRole("region", { name: "Store requests" });
    const items = store.getByRole("listitem");
    await expect(items).toHaveCount(2);
    // Newest first, as the query asks.
    await expect(items.nth(0)).toContainText("Newest Requester");
    await expect(items.nth(0)).toContainText(
      "ShelterPawtners sticker pack × 2",
    );
    await expect(items.nth(0)).toContainText("248-555-0100");
    await expect(items.nth(1)).toContainText("Contacted");
    await expect(items.nth(1)).toContainText("Size");
    expect(calls.find((c) => c.name === "store_requests")?.search).toContain(
      "order=created_at.desc",
    );
    await expectAccessible(page, "#store-requests");
    await expectNoOverflow(page);
    await store.screenshot({
      path: info.outputPath(`store-requests-admin-${width}.png`),
    });

    // Contacted requests can only be fulfilled or declined.
    await expect(
      items.nth(1).getByRole("button", { name: /^Mark contacted/ }),
    ).toHaveCount(0);

    const contact = items
      .nth(0)
      .getByRole("button", { name: /^Mark contacted/ });
    await contact.focus();
    await page.keyboard.press("Enter");
    await expect(store.getByRole("status")).toHaveText(
      "Newest Requester's request is now contacted.",
    );
    await expect(items.nth(0)).toContainText("Contacted");
    expect(
      calls.find((c) => c.name === "set_store_request_status")?.args,
    ).toEqual({ p_request_id: storeRows[0].id, p_status: "contacted" });

    await store.getByLabel("Show").selectOption("all");
    await expect(store.getByRole("listitem")).toHaveCount(3);
    await expect(store.getByRole("listitem").nth(2)).toContainText("Fulfilled");
  });
}

test("declining asks first, and a refused decision is explained", async ({
  page,
}) => {
  const calls = await install(page, "partner_admin", {
    queue: [joinRequest],
  });
  await page.goto("/dashboard");
  const panel = page.getByRole("region", { name: "Access requests" });
  const decline = panel.getByRole("button", { name: /^Decline / });

  page.once("dialog", (dialog) => dialog.dismiss());
  await decline.click();
  expect(
    calls.filter((c) => c.name === "decide_organization_access_request"),
  ).toHaveLength(0);

  page.once("dialog", (dialog) => dialog.accept());
  await decline.click();
  await expect(panel.getByRole("status")).toHaveText(
    `${joinRequest.requester_name}'s request for ${org.name} was declined.`,
  );
  expect(
    calls.find((c) => c.name === "decide_organization_access_request")?.args,
  ).toMatchObject({ p_decision: "decline" });
});

test("a second decision on a decided request shows the refusal", async ({
  page,
}) => {
  await install(page, "partner_admin", {
    decideError: "This request was already approved.",
  });
  await page.goto("/dashboard");
  const panel = page.getByRole("region", { name: "Access requests" });
  await panel.getByRole("button", { name: /^Approve / }).click();
  await expect(panel.getByRole("alert")).toHaveText(
    "This request was already approved.",
  );
});

test("managers with nothing pending see no panel", async ({ page }) => {
  const calls = await install(page, "partner_admin", { queue: [] });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Manage your organization" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      calls.some((c) => c.name === "organization_access_request_queue"),
    )
    .toBe(true);
  await expect(
    page.getByRole("region", { name: "Access requests" }),
  ).toHaveCount(0);
});

test("a non-administrator on Administration gets neither queue", async ({
  page,
}) => {
  const calls = await install(page, "partner_admin");
  await page.goto("/administration?page=store");
  await expect(
    page.getByRole("heading", { name: "Administration", level: 1 }),
  ).toBeVisible();
  // Roles are known, so an admin panel would have rendered by now.
  await expect
    .poll(() => calls.filter((c) => c.name === "user_roles").length)
    .toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("region", { name: "Store requests" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Access requests" }),
  ).toHaveCount(0);
  expect(calls.filter((c) => c.name === "store_requests")).toHaveLength(0);
});
