import { describe, expect, it } from "vitest";
import { entryText, personas, type CaseEntry, type SupportCase } from "./cases";

const entry = (kind: string, details: Record<string, string> | null) =>
  entryText({ kind, details } as CaseEntry);

describe("support case history", () => {
  it("says what changed in words", () => {
    expect(
      entry("triaged", { field: "category", from: "other", to: "card_use" }),
    ).toBe("Type changed from Something else to Using a ShelterCARD");
    expect(
      entry("resolved", { from: "new", to: "resolved", outcome: "fixed" }),
    ).toBe("Status changed from New to Resolved: Problem fixed");
    expect(
      entry("resolved", {
        from: "resolved",
        to: "resolved",
        outcome: "answered",
      }),
    ).toBe("Outcome changed: Question answered");
  });
});

describe("personas", () => {
  it("lists every role and names a member with none", () => {
    expect(
      personas({ personas: ["guardian", "business"] } as SupportCase),
    ).toEqual(["Guardian", "Business"]);
    expect(personas({ personas: [] as string[] } as SupportCase)).toEqual([
      "Member",
    ]);
  });
});
