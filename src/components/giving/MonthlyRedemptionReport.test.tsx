import { describe, expect, it } from "vitest";
import { toCsv } from "../../lib/csv";
import { calendarDay, detroitMonth } from "../../lib/detroit-month";
import {
  monthlyRedemptionCsv,
  type MonthlyRedemptionRow,
} from "./MonthlyRedemptionReport";

const row: MonthlyRedemptionRow = {
  organization_id: "org",
  business_name: "Main Street Diner",
  month: "2027-01-01",
  confirmed_count: 30,
  reversed_count: 2,
  correction_count: 0,
  net_count: 28,
  closes_on: "2027-02-05",
  is_closed: true,
};

describe("monthly redemptions", () => {
  it("exports one line per business: 30 used, 2 reversed, 28 net", () => {
    expect(monthlyRedemptionCsv([row]).split("\r\n")[1]).toBe(
      '"Main Street Diner","2027-01","30","2","0","28","2027-02-05","Final"',
    );
  });

  it("keeps negative numbers but never exports a name as a formula", () => {
    expect(toCsv([["=HYPERLINK(1)", "-10.00", -1, "+1 Cafe"]])).toBe(
      '"\'=HYPERLINK(1)","-10.00","-1","\'+1 Cafe"\r\n',
    );
  });

  it("uses the Detroit month, also across a year end", () => {
    const newYear = new Date("2027-01-01T03:00:00Z"); // 10 pm Dec 31 in Detroit
    expect(detroitMonth(0, newYear)).toBe("2026-12");
    expect(detroitMonth(12, newYear)).toBe("2025-12");
    expect(detroitMonth(1, new Date("2027-01-15T12:00:00Z"))).toBe("2026-12");
  });

  it("shows a server date as that day", () => {
    expect(calendarDay("2027-01-05")).toBe("Jan 5, 2027");
  });
});
