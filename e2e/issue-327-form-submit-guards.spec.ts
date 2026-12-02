import { expect, test, type Page, type Route } from "@playwright/test";

// Issue #327: two client-side form defects. Both depend only on response
// timing, so every backend call is intercepted and held or answered here --
// nothing reaches a database. The loopback requirement keeps this spec from
// ever running against a hosted project.
const supabaseUrl = process.env.PLAYWRIGHT_SUPABASE_URL ?? "";
const isLoopback = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(
  supabaseUrl,
);

const userId = "00000000-0000-4000-8000-000000000327";
const orgId = "10000000-0000-4000-8000-000000000327";
const offerId = "20000000-0000-4000-8000-000000000327";
const petId = "30000000-0000-4000-8000-000000000327";

async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  });
}

type Handler = (route: Route, path: string, method: string) => Promise<boolean>;

async function mockBackend(page: Page, handler: Handler) {
  const user = {
    id: userId,
    aud: "authenticated",
    role: "authenticated",
    email: "issue-327@example.invalid",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  const session = {
    access_token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
  const storageKey = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [storageKey, JSON.stringify(session)],
  );
  await page.route(`${new URL(supabaseUrl).origin}/**`, async (route) => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname;
    if (method === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "*",
        },
      });
    if (await handler(route, path, method)) return;
    if (path.startsWith("/auth/")) return json(route, user);
    return json(route, method === "GET" ? [] : null);
  });
}

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}

test.describe("Issue #327 form submit guards", () => {
  test.skip(!isLoopback, "Needs a loopback PLAYWRIGHT_SUPABASE_URL.");

  for (const [first, second] of [
    ["Save & publish", "Save & publish"],
    ["Save draft", "Save & publish"],
  ]) {
    test(`Quick Offer creates once for ${first} then ${second}`, async ({
      page,
    }) => {
      const create = gate();
      const publish = gate();
      let creates = 0;
      let publishes = 0;
      await mockBackend(page, async (route, path) => {
        if (path.endsWith("/organization_memberships")) {
          await json(route, [
            { organizations: { id: orgId, public_name: "Mock Vendor" } },
          ]);
        } else if (path.endsWith("/rpc/create_partner_offer")) {
          creates += 1;
          await create.opened;
          await json(route, offerId);
        } else if (path.endsWith("/rpc/set_partner_offer_state")) {
          publishes += 1;
          await publish.opened;
          await json(route, "published");
        } else return false;
        return true;
      });

      await page.goto("/partner/offers");
      await page.getByLabel("Title").fill("Mock offer");
      await page.getByLabel("Deal / description").fill("Ten percent off.");

      // Two clicks in one task: no re-render can disable the buttons between
      // them, which is the double-tap case.
      await page.evaluate(
        (labels) => {
          const buttons = [...document.querySelectorAll("button")];
          for (const label of labels)
            buttons.find((b) => b.textContent === label)!.click();
        },
        [first, second],
      );

      const saveAndPublish = page.getByRole("button", {
        name: "Save & publish",
      });
      const saveDraft = page.getByRole("button", { name: "Save draft" });
      await expect(saveAndPublish).toBeDisabled();
      await expect(saveDraft).toBeDisabled();
      create.open();

      if (first === "Save & publish") {
        // The guard must still hold between create and publish.
        await expect.poll(() => publishes).toBe(1);
        await expect(saveAndPublish).toBeDisabled();
        await expect(
          page.getByRole("button", { name: "New offer" }),
        ).toBeDisabled();
      }
      publish.open();

      await expect(saveAndPublish).toBeEnabled();
      await expect(saveDraft).toBeEnabled();
      expect(creates).toBe(1);
      expect(publishes).toBe(first === "Save & publish" ? 1 : 0);
    });
  }

  test("Quick Offer can be retried after a failed create", async ({ page }) => {
    let creates = 0;
    await mockBackend(page, async (route, path) => {
      if (path.endsWith("/organization_memberships")) {
        await json(route, [
          { organizations: { id: orgId, public_name: "Mock Vendor" } },
        ]);
      } else if (path.endsWith("/rpc/create_partner_offer")) {
        creates += 1;
        await json(route, { message: "Mock create failure" }, 400);
      } else return false;
      return true;
    });

    await page.goto("/partner/offers");
    await page.getByLabel("Title").fill("Mock offer");
    const saveDraft = page.getByRole("button", { name: "Save draft" });
    await saveDraft.click();
    await expect(page.getByRole("status")).toContainText("Mock create failure");
    await expect(saveDraft).toBeEnabled();
    await saveDraft.click();
    await expect.poll(() => creates).toBe(2);
  });

  test("Passport microchip save clears the form and reports success", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await mockBackend(page, async (route, path, method) => {
      if (path.endsWith("/guardianships")) {
        const row = {
          relationship: "primary",
          pets: {
            id: petId,
            name: "Mock Pet",
            species: "dog",
            breed: null,
            birth_date: null,
            altered_status: "unknown",
            adopted_self_reported: false,
            weight_minor: null,
            weight_unit: null,
          },
        };
        const single = route
          .request()
          .headers()
          ["accept"]?.includes("vnd.pgrst.object");
        await json(route, single ? row : [row]);
      } else if (path.endsWith("/pet_identifiers") && method === "POST") {
        await json(
          route,
          {
            id: "40000000-0000-4000-8000-000000000327",
            identifier_value: "985000000000327",
            issuer_manufacturer: "Mock Issuer",
            verification_status: "unverified",
            created_at: "2026-01-01T00:00:00Z",
          },
          201,
        );
      } else return false;
      return true;
    });

    await page.goto(`/pets/${petId}`);
    const number = page.locator('input[name="identifier_value"]');
    const issuer = page.locator('input[name="issuer_manufacturer"]');
    await page.locator("details", { has: number }).locator("summary").click();
    await number.fill("985000000000327");
    await issuer.fill("Mock Issuer");
    await page.getByRole("button", { name: "Save microchip number" }).click();

    await expect(page.getByText("Microchip number saved.")).toBeVisible();
    await expect(number).toHaveValue("");
    await expect(issuer).toHaveValue("");
    expect(errors).toEqual([]);
  });
});
