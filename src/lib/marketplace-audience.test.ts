import { describe, expect, it } from "vitest";
import { audienceFromChannelParam } from "./marketplace-audience";
import { marketSideFromAudience } from "./marketplace-offers";

describe("marketplace audience mapping", () => {
  it("reads a recognized channel param as its matching audience", () => {
    expect(audienceFromChannelParam("pet")).toBe("pet");
    expect(audienceFromChannelParam("rave")).toBe("rave");
  });

  it("treats missing or unrecognized channel params as 'all'", () => {
    expect(audienceFromChannelParam(null)).toBe("all");
    expect(audienceFromChannelParam("")).toBe("all");
    expect(audienceFromChannelParam("shared")).toBe("all");
  });

  it("maps legacy audience URL values to structured market sides", () => {
    expect(marketSideFromAudience("pet")).toBe("pets");
    expect(marketSideFromAudience("rave")).toBe("people");
  });

  it("maps 'all' to no channel filter", () => {
    expect(marketSideFromAudience("all")).toBeNull();
  });
});
