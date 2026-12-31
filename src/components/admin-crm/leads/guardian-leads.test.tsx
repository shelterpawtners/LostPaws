import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GuardianLeads } from "./GuardianLeads";
import { openStages, parseDays, stageText } from "./guardian-leads";

vi.mock("../../../lib/supabase", () => ({ supabase: null }));

describe("Guardian leads", () => {
  it("offers the six stages, and follows up only the open two", () => {
    expect(Object.values(stageText)).toEqual([
      "New",
      "Contacted",
      "Joined",
      "Declined",
      "Opted out",
      "Expired",
    ]);
    expect(openStages).toEqual(["new", "contacted"]);
  });

  it("reads the proposed reminder days in order", () => {
    expect(parseDays("60, 3,10,30")).toEqual([3, 10, 30, 60]);
    expect(parseDays("75")).toEqual([75]);
  });

  it.each(["", "0", "90", "3, 3", "1,2,3,4,5,6,7", "-1", "2.5", "3,"])(
    "refuses the days %j",
    (text) => {
      expect(parseDays(text)).toBeNull();
    },
  );

  it("says reminders are off before anything has loaded", () => {
    const markup = renderToStaticMarkup(<GuardianLeads />);
    expect(markup).toContain("Guardian leads");
    expect(markup).toContain("Reminders are off. Nothing is sent to anyone.");
  });
});
