import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { botCheckMessage, botCheckSiteKey } from "./bot-check";

describe("bot check", () => {
  it("is on for the live site only, unless a test key is set", () => {
    expect(botCheckSiteKey("shelterpawtners.com")).toMatch(/^0x4/);
    expect(botCheckSiteKey("www.shelterpawtners.com")).toMatch(/^0x4/);
    expect(botCheckSiteKey("127.0.0.1", "")).toBeUndefined();
    expect(botCheckSiteKey("127.0.0.1", "test-key")).toBe("test-key");
  });

  it("explains a refused check and leaves other errors alone", () => {
    expect(botCheckMessage({ code: "captcha_failed" })).toContain("a person");
    expect(botCheckMessage({ code: "invalid_credentials" })).toBeUndefined();
    expect(botCheckMessage(null)).toBeUndefined();
  });

  it("is allowed by the site's security policy", () => {
    const policy = readFileSync("vercel.json", "utf8");
    const allows = (rule: string) =>
      new RegExp(`${rule} [^;]*https://challenges\\.cloudflare\\.com`).test(
        policy,
      );
    expect(allows("script-src")).toBe(true);
    expect(allows("frame-src")).toBe(true);
  });
});
