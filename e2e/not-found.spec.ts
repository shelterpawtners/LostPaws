import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The 404 page is the landing spot for every stale or mistyped link, so it
// must offer a way forward at every width without overflowing.
for (const width of [375, 768, 1280]) {
  test(`404 offers keyboard-reachable ways forward at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/this-page-does-not-exist");

    const main = page.locator("#main");
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(
      "That trail does not lead anywhere yet.",
    );

    const expected = [
      ["Go home", "/"],
      ["Report a broken link", "/support"],
      ["Partner directory", "/directory"],
      ["Events", "/events"],
      ["Learn", "/learn"],
    ] as const;
    for (const [name, href] of expected) {
      const link = main.getByRole("link", { name: new RegExp(`^${name}`) });
      await expect(link).toHaveAttribute("href", href);
      const box = await link.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      expect(box.h, `${name} target height`).toBeGreaterThanOrEqual(44);
      expect(box.w, `${name} target width`).toBeGreaterThanOrEqual(44);
    }

    const cards = main.getByRole("region", {
      name: "Popular places to pick up the trail",
    });
    await cards.getByRole("link", { name: "Partner directory" }).focus();
    await page.keyboard.press("Tab");
    await expect(cards.getByRole("link", { name: "Events" })).toBeFocused();

    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(client + 1);

    const audit = await new AxeBuilder({ page })
      .include("#main")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
  });
}
