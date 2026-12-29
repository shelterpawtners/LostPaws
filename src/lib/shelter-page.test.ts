import { describe, expect, it } from "vitest";
import { daysWaiting, parseContent, readableBrand, tidy } from "./shelter-page";

describe("shelter page content", () => {
  it("keeps only https links and drops empty entries", () => {
    expect(
      parseContent({
        links: { donate: "javascript:alert(1)", apply: "https://a.example" },
        needs: [{ label: "Towels", link: "http://a.example" }, {}],
        about: { story: "" },
      }),
    ).toEqual({
      links: { apply: "https://a.example" },
      needs: [{ label: "Towels" }],
    });
  });

  it("leaves a bad link in a draft so the database can refuse it", () => {
    expect(tidy({ links: { donate: "http://a.example" }, pets: [{}] })).toEqual(
      { links: { donate: "http://a.example" } },
    );
  });

  it("darkens a light brand colour until white text is readable", () => {
    const colour = readableBrand("#ffee00")!;
    const [r, g, b] = colour.match(/[0-9a-f]{2}/g)!.map((part) => {
      const c = parseInt(part, 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    expect(
      1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05),
    ).toBeGreaterThan(7);
    expect(readableBrand("red")).toBeUndefined();
  });

  it("counts days waiting only for a real past date", () => {
    const now = new Date("2026-12-29T12:00:00Z");
    expect(daysWaiting("2026-12-19", now)).toBe(10);
    expect(daysWaiting("2027-01-02", now)).toBeNull();
    expect(daysWaiting("soon", now)).toBeNull();
  });
});
