import { describe, expect, it } from "vitest";
import { companyFeeCsv, type CompanyFeeRow } from "./CompanyFeeReport";

const row: CompanyFeeRow = {
  organization_id: "org",
  business_name: "Main Street Diner",
  charge_count: 40,
  charged_minor: 4000,
  credit_count: 2,
  credited_minor: 200,
  net_minor: 3800,
};

describe("platform fee report", () => {
  it("exports one line per business: $40 charged, $2 credited, $38 owed", () => {
    expect(companyFeeCsv([row], "2027-01").split("\r\n")[1]).toBe(
      '"Main Street Diner","2027-01","40","40.00","2","2.00","38.00"',
    );
  });

  it("keeps a credit-only month negative", () => {
    const credit = {
      ...row,
      charge_count: 0,
      charged_minor: 0,
      credit_count: 1,
      credited_minor: 100,
      net_minor: -100,
    };
    expect(companyFeeCsv([credit], "2027-02")).toContain('"-1.00"');
  });
});
