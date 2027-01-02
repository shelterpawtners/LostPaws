import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { allLandings } from "../src/lib/persona-landings";
import {
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";
import {
  DEMO_PASSWORD,
  installPersonaDemo,
  PERSONA_DEMOS,
  type PersonaDemo,
} from "./helpers/persona-demo";

// Issue 598: walk each persona from its landing to the place it finds offers
// or benefits, with one demo account per persona (e2e/helpers/persona-demo.ts).
// Screenshots are written only when PERSONA_TOUR_DIR is set (local evidence
// runs); in CI the tour just asserts. Runs only under e2e/intercepted.config.ts.

const tourDir = process.env.PERSONA_TOUR_DIR;
const widths = [390, 768, 1280] as const;
const notFoundHeading = "That trail does not lead anywhere yet.";

/** Copy worth a human look: retired names or terms the persona rules avoid. */
const wordingFlags: [string, RegExp][] = [
  ["retired pet profile name", /Pet profile/],
  ["'vendor' wording", /\bvendors?\b/i],
  ["'partner' instead of Pawtner", /\bpartners?\b/i],
  ["savings claim (OD-003)", /\bsav(e|ings)\b/i],
  ["donation claim (OD-003/OD-007)", /\bdonat/i],
  ["paid-plan wording", /\b(subscription|per month|\$\d)/i],
];

type StepNote = {
  step: string;
  url: string;
  h1: string[];
  screenshots: string[];
  flags: string[];
};

async function capture(page: Page, persona: PersonaDemo, step: string) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  const shots: string[] = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 390) {
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect
        .soft(overflow, `${step}: horizontal overflow at 390`)
        .toBeLessThanOrEqual(1);
    }
    if (tourDir) {
      const dir = join(tourDir, persona.slug);
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `${step}-${width}.png`);
      await page.screenshot({
        path: file,
        fullPage: true,
        animations: "disabled",
      });
      shots.push(file);
    }
  }
  // Lazy routes render after network idle on slow runners; wait for a heading.
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
  const h1 = await page.locator("h1").allInnerTexts();
  expect.soft(h1, `${step}: exactly one h1`).toHaveLength(1);
  expect(h1.join(" "), `${step}: reached the not-found page`).not.toContain(
    notFoundHeading,
  );
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.nodes.length})`);
  expect
    .soft(serious, `${step}: serious or critical axe violations`)
    .toEqual([]);
  const text = await page
    .locator("main, #main")
    .first()
    .innerText()
    .catch(() => "");
  const flags = wordingFlags
    .filter(([, re]) => re.test(text))
    .map(([label, re]) => `${label}: "${text.match(re)?.[0]}"`);
  return {
    step,
    url: new URL(page.url()).pathname + new URL(page.url()).search,
    h1,
    screenshots: shots,
    flags,
  } satisfies StepNote;
}

test.describe("Persona demo tour (issue 598)", () => {
  test.describe.configure({ timeout: 120_000 });
  test.beforeEach(requireInterceptedConfig);
  test.beforeEach(async ({ page }) => {
    resetBlocked();
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  for (const persona of PERSONA_DEMOS) {
    test(`${persona.slug}: landing to offers with ${persona.email}`, async ({
      page,
    }) => {
      const demo = await installPersonaDemo(page, persona);
      const notes: StepNote[] = [];
      const landing =
        persona.slug === "platform-admin"
          ? "/login"
          : `/participate/${persona.slug}`;

      await test.step("landing", async () => {
        await page.goto(landing);
        notes.push(await capture(page, persona, "1-landing"));
      });

      if (persona.slug !== "platform-admin") {
        await test.step("primary CTA", async () => {
          await page.setViewportSize({ width: 1280, height: 900 });
          const cta = page
            .locator(
              "main .sp-btn--primary, main a.btn-primary, main .button.primary",
            )
            .first();
          const fallback = page
            .locator("main a")
            .filter({ has: page.locator("svg") })
            .first();
          const target = (await cta.count()) ? cta : fallback;
          const href = await target.getAttribute("href");
          expect(href, "primary CTA has a destination").toBeTruthy();
          await target.click();
          await page.waitForURL((u) => u.pathname !== landing);
          notes.push(await capture(page, persona, "2-cta"));
        });
      }

      await test.step("sign up or sign in", async () => {
        await page.setViewportSize({ width: 1280, height: 900 });
        if (persona.accountType) {
          if (!page.url().includes("/register?type="))
            await page.goto(`/register?type=${persona.accountType}`);
          if (persona.accountType === "guardian") {
            const [first, ...rest] = persona.displayName.split(" ");
            await page.locator('input[name="first_name"]').fill(first!);
            await page
              .locator('input[name="last_name"]')
              .fill(rest.join(" ") || "Demo");
          } else
            await page.locator('input[name="name"]').fill(persona.displayName);
          await page.locator('input[name="email"]').fill(persona.email);
          await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
          await page
            .locator('input[name="confirm_password"]')
            .fill(DEMO_PASSWORD);
          await page.locator('form input[type="checkbox"][required]').check();
          notes.push(await capture(page, persona, "3-signup"));
          await page.getByRole("button", { name: "Create account" }).click();
          await expect(page).toHaveURL(
            new RegExp(`/onboarding/${persona.accountType}`),
          );
        } else {
          if (!page.url().includes("/login")) await page.goto("/login");
          await page.locator('input[name="email"]').fill(persona.email);
          await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
          notes.push(await capture(page, persona, "3-signin"));
          await page.locator('form button[type="submit"]').first().click();
          await page.waitForURL((u) => u.pathname !== "/login");
        }
        notes.push(await capture(page, persona, "4-first-signed-in"));
      });

      await test.step("offers or benefits", async () => {
        demo.seed();
        await page.goto(persona.offersPath);
        notes.push(await capture(page, persona, "5-offers"));
      });

      if (tourDir) {
        writeFileSync(
          join(tourDir, persona.slug, "notes.json"),
          JSON.stringify(
            {
              persona: persona.slug,
              email: persona.email,
              notes,
              unmocked: [...new Set(demo.unmocked)],
              writes: demo.writes,
            },
            null,
            2,
          ),
        );
      }
    });
  }
});

test.describe("Persona entry links", () => {
  test.describe.configure({ mode: "parallel", timeout: 120_000 });
  test.beforeEach(requireInterceptedConfig);

  const entries = [
    ...allLandings.map(({ slug }) => `/participate/${slug}`),
    "/register",
  ];

  for (const width of widths) {
    for (const entry of entries) {
      test(`${entry} keyboard navigation at ${width}px`, async ({
        page,
        baseURL,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await installPersonaDemo(page, PERSONA_DEMOS[0]);
        await page.goto(entry);

        const main = page.getByRole("main");
        const heading = main.getByRole("heading", { level: 1 });
        await expect(heading).toBeVisible();
        const entryHeading = await heading.innerText();
        const links = main.getByRole("link");
        const labels = await links.allTextContents();
        expect(labels.length).toBeGreaterThan(0);

        const axe = await new AxeBuilder({ page }).analyze();
        expect
          .soft(
            axe.violations
              .filter(
                ({ impact }) => impact === "serious" || impact === "critical",
              )
              .map(({ id, nodes }) => ({
                id,
                targets: nodes.map(({ target }) => target),
              })),
          )
          .toEqual([]);

        for (const [index, label] of labels.entries()) {
          await test.step(label.replace(/\s+/g, " ").trim(), async () => {
            if (index > 0) await page.goBack();
            await expect(page).toHaveURL(new URL(entry, baseURL).href);
            await expect(heading).toHaveText(entryHeading, { timeout: 20_000 });
            await expect(links).toHaveCount(labels.length);
            const link = links.nth(index);
            const href = await link.getAttribute("href");
            expect(href).toBeTruthy();
            const source = new URL(page.url());
            const destination = new URL(href!, source);
            expect(destination.origin).toBe(baseURL);
            expect(destination.href).not.toBe(source.href);

            await link.focus();
            await expect(link).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(page).toHaveURL(destination.href);

            if (
              destination.pathname === source.pathname &&
              destination.search === source.search
            ) {
              expect(destination.hash).not.toBe("");
              const target = main.locator(
                `[id=${JSON.stringify(decodeURIComponent(destination.hash.slice(1)))}]`,
              );
              await expect(target).toBeVisible();
              await expect(target).toBeInViewport();
              return;
            }

            await expect(async () => {
              const title = await heading.innerText({ timeout: 1_000 });
              expect(title).not.toBe(notFoundHeading);
              expect(title).not.toBe(entryHeading);
            }).toPass({ timeout: 20_000 });
            if (
              destination.pathname === "/register" &&
              destination.searchParams.has("type")
            ) {
              await expect(
                main.getByRole("button", { name: "Create account" }),
              ).toBeVisible();
            }
          });
        }
      });
    }
  }
});
