import { expect, test, type Page } from "@playwright/test";
import { APP_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// Remaining PR #310 review findings: keyboard focus and the Passport
// verification summary. Runs only under e2e/intercepted.config.ts.

const petId = "30000000-0000-4000-8000-000000000310";

/** Answers the given tables; every other read is an empty list. */
async function mockReads(page: Page, tables: Record<string, unknown>) {
  await mockBackend(page, async (route, path, method) => {
    if (path === "/rest/v1/rpc/guardian_activity_feed") {
      await json(route, []);
      return true;
    }
    if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
    const body = tables[path.slice("/rest/v1/".length)] ?? [];
    const single = route
      .request()
      .headers()
      ["accept"]?.includes("vnd.pgrst.object");
    await json(route, single && Array.isArray(body) ? body[0] : body);
    return true;
  });
}

const guardianship = {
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

const request = (status: string) => ({
  id: "40000000-0000-4000-8000-000000000310",
  shelter_name: "Mock Shelter",
  status,
  token_expires_at: null,
  reminder_count: 0,
});

test.describe("PR #310 accessibility and Passport follow-ups", () => {
  test.beforeEach(requireInterceptedConfig);

  test.beforeEach(async ({ page, baseURL }) => {
    expect(baseURL).toBe(APP_ORIGIN);
    resetBlocked();
    await blockEverythingElse(page);
  });

  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
  });

  for (const filled of [false, true]) {
    test(`view-only Passport shows ${filled ? "recorded fields" : "the allergy exception for empty fields"}`, async ({
      page,
    }) => {
      await mockReads(page, {
        guardianships: [
          {
            ...guardianship,
            relationship: "co_guardian",
            pets: {
              ...guardianship.pets,
              breed: filled ? "Collie" : null,
              birth_date: filled ? "2020-02-03" : null,
              altered_status: filled ? "spayed" : "unknown",
              weight_minor: filled ? 254 : null,
              weight_unit: filled ? "lb" : null,
            },
          },
        ],
        pet_allergies: filled ? [{ allergen: "Chicken" }] : [],
      });
      await page.goto(`/pets/${petId}`);
      await expect(
        page.getByText(
          filled ? "Allergies: Chicken" : "Allergies: not recorded",
        ),
      ).toBeVisible();
      for (const name of ["Breed", "Birth date"]) {
        await expect(page.getByLabel(name, { exact: true })).toHaveCount(
          filled ? 1 : 0,
        );
      }
      await expect(
        page.getByRole("combobox", { name: "Spay/neuter status" }),
      ).toHaveCount(filled ? 1 : 0);
      if (filled) {
        await expect(page.getByLabel("Breed", { exact: true })).toHaveValue(
          "Collie",
        );
        await expect(page.getByText("25.4 lb")).toBeVisible();
      } else {
        await expect(
          page.locator("summary").filter({ hasText: /Weight|Microchip/ }),
        ).toHaveCount(0);
      }
    });
  }

  test("primary Guardian can edit blank basics in the optional section", async ({
    page,
  }) => {
    await mockReads(page, { guardianships: [guardianship] });
    await page.goto(`/pets/${petId}`);
    await expect(page.getByText("Allergies: not recorded")).toBeVisible();
    const optional = page.getByRole("region", {
      name: "Complete this PawsPort",
    });
    const breed = optional.getByLabel("Breed", { exact: true });
    await expect(breed).toHaveCount(0);
    await optional.getByRole("button", { name: "Add optional basics" }).click();
    await expect(breed).toBeEditable();
    await optional
      .getByRole("button", { name: "Hide optional basics" })
      .click();
    await expect(breed).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Save PawsPort" }),
    ).toHaveCount(1);
  });

  test("PawsPort switches pets and uses verified adoption for the certified cover", async ({
    page,
  }) => {
    const other = {
      ...guardianship.pets,
      id: "30000000-0000-4000-8000-000000000311",
      name: "Other Pet",
    };
    await mockBackend(page, async (route, path, method) => {
      if (path.endsWith("/guardian_activity_feed")) {
        await json(route, []);
        return true;
      }
      if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
      const query = new URL(route.request().url()).searchParams;
      const single = route
        .request()
        .headers()
        .accept?.includes("vnd.pgrst.object");
      if (
        path.endsWith("/guardianships") &&
        (query.get("select") ?? "").startsWith("relationship,pets(")
      ) {
        await json(route, [guardianship, { ...guardianship, pets: other }]);
      } else if (
        path.endsWith("/pet_adoption_records") &&
        query.get("pet_id") === "eq." + petId
      ) {
        const record = {
          id: "40000000-0000-4000-8000-000000000311",
          adoption_date: null,
          shelter_name: null,
          record_status: "verified",
        };
        await json(
          route,
          query.get("select") === "id,record_status" ? [record] : record,
        );
      } else {
        await json(route, single ? null : []);
      }
      return true;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/pets/" + petId);
    await expect(
      page.getByText("Shelter Certified PawsPort", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Choose a pet").selectOption(other.id);
    await expect(
      page.getByRole("heading", { name: "Other Pet" }),
    ).toBeVisible();
    await expect(page.getByText("Pet PawsPort", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Shelter Certified PawsPort", { exact: true }),
    ).toHaveCount(0);
  });

  for (const [status, label] of [
    ["submitted", "Submitted"],
    ["declined", "Unable to verify"],
    ["confirmed", "Verified"],
    [null, "Not started"],
  ] as const) {
    test(`Passport summary for a ${status ?? "missing"} request reads ${label}`, async ({
      page,
    }) => {
      await mockReads(page, {
        guardianships: [guardianship],
        adoption_verification_requests: status ? [request(status)] : [],
      });
      await page.goto(`/pets/${petId}`);
      const summary = page.locator("summary", {
        hasText: "Adoption verification",
      });
      await expect(summary.locator(".gfAccordionHint")).toHaveText(label);
    });
  }

  test("picking a role on a phone keeps keyboard focus", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockReads(page, { user_roles: [{ role_code: "guardian" }] });
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Your roles" });
    const toggle = nav.locator(".accountSectionNavToggle");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await nav.locator(".accountSectionNavItem").first().focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
  });

  test("the photo picker shows keyboard focus", async ({ page }) => {
    await mockReads(page, {});
    await page.goto("/onboarding/guardian");
    const picker = page.locator(".gfPhotoPicker").first();
    await expect(picker).toHaveCSS("outline-style", "none");
    // Reach the file input by keyboard so :focus-visible applies.
    await picker.locator('input[type="file"]').focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(picker.locator('input[type="file"]')).toBeFocused();
    await expect(picker).toHaveCSS("outline-style", "solid");
  });
});
