import { describe, expect, it } from "vitest";
import { claimLinkReturnPath } from "./claim-link";

describe("claimLinkReturnPath", () => {
  it("keeps the listing claim address and adds the role", () => {
    const path = claimLinkReturnPath(
      "/directory?browse=listings&listing=abc&claim=abc",
      " Shelter director ",
    );
    const url = new URL(path, "https://example.invalid");
    expect(url.pathname).toBe("/directory");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      browse: "listings",
      listing: "abc",
      claim: "abc",
      finish: "email",
      role: "Shelter director",
    });
  });

  it("encodes roles with symbols", () => {
    const path = claimLinkReturnPath("/directory?claim=x", "Owner & director");
    expect(
      new URL(path, "https://example.invalid").searchParams.get("role"),
    ).toBe("Owner & director");
  });
});
