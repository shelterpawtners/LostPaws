import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminReportQueue } from "./AdminReportQueue";
import { createBusinessReportsApi, detroitDay, monthName } from "./api";
import { BusinessMonthReports } from "./BusinessMonthReports";

type Call = [string, Record<string, unknown> | undefined];

function fake(error: { code?: string; message: string } | null = null) {
  const calls: Call[] = [];
  const api = createBusinessReportsApi({
    rpc: (name, args) => {
      calls.push([name, args]);
      return Promise.resolve({ data: error ? null : [], error });
    },
  });
  return { api, calls };
}

describe("monthly business report calls", () => {
  it("asks the database with the business, month and answer", async () => {
    const { api, calls } = fake();
    await api.listReports("org");
    await api.listLines("org", "2026-12-01");
    await api.answerLine("org", "r1", "confirmed");
    await api.answerLine("org", "r2", "disputed", "Not our sale");
    await api.submitReport("org", "2026-12-01");
    await api.queue();
    await api.resolveDispute("r2", "upheld", "Checked");
    await api.liftSuspension("org", "2026-12-01", "Spoke with them");
    expect(calls).toEqual([
      ["business_month_reports", { p_organization_id: "org" }],
      [
        "business_month_report_lines",
        { p_organization_id: "org", p_month: "2026-12-01" },
      ],
      [
        "answer_business_report_line",
        {
          p_organization_id: "org",
          p_redemption_id: "r1",
          p_answer: "confirmed",
          p_note: null,
        },
      ],
      [
        "answer_business_report_line",
        {
          p_organization_id: "org",
          p_redemption_id: "r2",
          p_answer: "disputed",
          p_note: "Not our sale",
        },
      ],
      [
        "submit_business_month_report",
        { p_organization_id: "org", p_month: "2026-12-01" },
      ],
      ["platform_business_report_queue", undefined],
      [
        "platform_resolve_report_dispute",
        { p_redemption_id: "r2", p_outcome: "upheld", p_note: "Checked" },
      ],
      [
        "platform_lift_business_suspension",
        {
          p_organization_id: "org",
          p_month: "2026-12-01",
          p_note: "Spoke with them",
        },
      ],
    ]);
  });

  it("shows the database's own words only for errors written for people", async () => {
    const refused = fake({ code: "55000", message: "Answer every line first" });
    await expect(refused.api.submitReport("org", "2026-12-01")).rejects.toThrow(
      "Answer every line first",
    );
    const hidden = fake({ code: "42501", message: "internal detail" });
    await expect(hidden.api.queue()).rejects.toThrow(
      "That did not work. Please try again.",
    );
  });

  it("names months and days on the Detroit calendar", () => {
    expect(monthName("2026-12-01")).toBe("December 2026");
    expect(detroitDay("2027-01-01")).toBe("1/1/2027");
    // 04:30 UTC on January 1 is still New Year's Eve in Detroit.
    expect(detroitDay("2027-01-01T04:30:00Z")).toBe("12/31/2026");
  });
});

describe("monthly business report screens", () => {
  it("announce that they are loading under a heading", () => {
    const { api } = fake();
    const business = renderToStaticMarkup(
      <BusinessMonthReports api={api} organizationId="org" />,
    );
    expect(business).toContain("Monthly redemption reports");
    expect(business).toContain('role="status"');
    const admin = renderToStaticMarkup(<AdminReportQueue api={api} />);
    expect(admin).toContain("Report disputes and suspensions");
    expect(admin).toContain('role="status"');
  });
});
