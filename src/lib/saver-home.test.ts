import { describe, expect, it } from "vitest";
import {
  daysLeft,
  endingThisWeek,
  readyClaims,
  saverTab,
  saverTabPath,
  usedByMonth,
  usedInMonth,
  type SaverClaim,
} from "./saver-home";

const now = new Date(2026, 11, 29, 12);
const at = (month: number, date: number) =>
  new Date(2026, month - 1, date, 12).toISOString();

function claim(id: string, over: Partial<SaverClaim> = {}): SaverClaim {
  return {
    claim_id: id,
    offer_id: `offer-${id}`,
    offer_title: id,
    business_name: "Fixture",
    business_logo_path: null,
    attribution: "household",
    display_state: "claimed",
    claimed_at: at(10, 1),
    pet_id: null,
    pet_name: null,
    redeemed_at: null,
    available_until: null,
    ...over,
  };
}
const used = (id: string, redeemed_at: string | null, attribution = "pet") =>
  claim(id, { display_state: "redeemed", redeemed_at, attribution });

describe("saver home tabs", () => {
  it("reads the tab from the URL and falls back to Overview", () => {
    expect(saverTab("", "")).toBe("overview");
    expect(saverTab("?tab=offers", "")).toBe("offers");
    expect(saverTab("?tab=nope", "")).toBe("overview");
  });
  it("keeps the older pets link working, with ?tab= first", () => {
    expect(saverTab("", "#guardian-pets")).toBe("pets");
    expect(saverTab("?tab=savings", "#guardian-pets")).toBe("savings");
  });
  it("round-trips every tab path", () => {
    for (const tab of ["overview", "pets", "account"] as const)
      expect(
        saverTab(new URL(saverTabPath(tab), "https://x.test").search, ""),
      ).toBe(tab);
  });
});

describe("saver home claims", () => {
  it("orders ready offers by end date with open-ended ones last", () => {
    const rows = [
      claim("open"),
      claim("later", { available_until: at(12, 31) }),
      claim("soon", { available_until: at(12, 30) }),
      claim("gone", { display_state: "expired" }),
    ];
    expect(readyClaims(rows).map((row) => row.claim_id)).toEqual([
      "soon",
      "later",
      "open",
    ]);
  });
  it("counts days left and keeps open-ended offers out of ending soon", () => {
    const soon = claim("soon", { available_until: at(12, 31) });
    const far = claim("far", {
      available_until: new Date(2027, 1, 1).toISOString(),
    });
    expect(daysLeft(soon, now)).toBe(2);
    expect(daysLeft(claim("open"), now)).toBeNull();
    expect(endingThisWeek([soon, far, claim("open")], now)).toEqual([soon]);
  });
  it("counts used offers by month, split by pet and person", () => {
    const rows = [
      used("a", at(12, 2)),
      used("b", at(11, 5), "household"),
      used("c", at(12, 20), "household"),
      used("undated", null),
      claim("reversed", { display_state: "reversed", redeemed_at: at(12, 3) }),
    ];
    expect(usedInMonth(rows, now).map((row) => row.claim_id)).toEqual([
      "c",
      "a",
    ]);
    expect(
      usedByMonth(rows).map(({ month, pets, you }) => [
        month.getMonth() + 1,
        pets,
        you,
      ]),
    ).toEqual([
      [12, 1, 1],
      [11, 0, 1],
      [10, 1, 0],
    ]);
  });
});
