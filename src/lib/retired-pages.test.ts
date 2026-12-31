import { describe, expect, it } from "vitest";
import config from "../../vercel.json?raw";

type Redirect = { source: string; destination: string };

describe("retired page redirects", () => {
  const redirects = (JSON.parse(config) as { redirects: Redirect[] }).redirects;
  const target = (source: string) =>
    redirects.find((redirect) => redirect.source === source)?.destination;

  it("sends the old vendor page to RAVE Shelter", () => {
    expect(target("/rave-vendors")).toBe("/rave");
    expect(target("/rave-vendors/")).toBe("/rave");
  });

  it("sends each placeholder page to the dashboard", () => {
    for (const path of [
      "/my-pets",
      "/savings",
      "/community",
      "/offers",
      "/locations",
      "/adoptions",
      "/transfers",
    ]) {
      expect(target(path), path).toBe("/dashboard");
    }
  });
});
