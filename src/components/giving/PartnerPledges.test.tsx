import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PartnerPledge } from "../../lib/giveback";
import {
  OfferPledge,
  PledgesEndingNotice,
  pledgeForOffer,
} from "./PartnerPledges";

const pledge = (over: Partial<PartnerPledge> = {}): PartnerPledge => ({
  commitment_id: "c1",
  offer_id: "o1",
  offer_title: "20% off grooming",
  amount_minor: 300,
  monthly_cap_minor: 6000,
  pledge_percent_bps: 500,
  typical_sale_minor: 6000,
  starts_on: "2026-12-01",
  ends_on: "2027-01-05",
  days_left: 20,
  recipient_name: "Royal Oak Civic Foundation",
  used_minor: 2000,
  held_minor: 1000,
  remaining_minor: 3000,
  budget_state: "open",
  ...over,
});

describe("PledgesEndingNotice", () => {
  it("reminds about pledges ending within 30 days, soonest first", () => {
    const html = renderToStaticMarkup(
      <PledgesEndingNotice
        pledges={[
          pledge({ commitment_id: "a", days_left: 20 }),
          pledge({ commitment_id: "b", days_left: 45 }),
          pledge({
            commitment_id: "c",
            days_left: 1,
            offer_id: null,
            offer_title: null,
          }),
        ]}
      />,
    );
    expect(html).toContain("2 shelter donation pledges end soon");
    expect(html.indexOf("ends tomorrow")).toBeLessThan(
      html.indexOf("ends in 20 days"),
    );
    expect(html).toContain(
      "All your rewards: your pledge to Royal Oak Civic Foundation ends tomorrow (Jan 5, 2027).",
    );
    expect(html).not.toContain("45 days");
  });

  it("renders nothing when no pledge ends soon", () => {
    expect(
      renderToStaticMarkup(
        <PledgesEndingNotice pledges={[pledge({ days_left: 31 })]} />,
      ),
    ).toBe("");
  });
});

describe("OfferPledge", () => {
  it("shows the month's budget, the 80% warning and the pause (D-055)", () => {
    const html = (over: Partial<PartnerPledge>) =>
      renderToStaticMarkup(<OfferPledge pledge={pledge(over)} />);
    expect(html({})).toContain(
      "This month: $20 used, $10 held for claimed codes, $30 of $60 left.",
    );
    expect(html({})).not.toMatch(/80%|paused/);
    expect(html({ budget_state: "warning" })).toContain("At least 80%");
    expect(html({ budget_state: "paused" })).toContain(
      "Offer paused: out of pledge budget.",
    );
  });

  it("shows the badge, the pledge and the pledged status, never given", () => {
    const html = renderToStaticMarkup(<OfferPledge pledge={pledge()} />);
    expect(html).toContain("Gives back");
    expect(html).toContain(
      "5% of a $60 sale: $3.00 for each reward used, up to $60 a month, until Jan 5, 2027.",
    );
    expect(html).toContain(
      "Pledged. Collection starts when the rescue confirms.",
    );
    expect(html).not.toMatch(/donated|given|tax/i);
  });

  it("prefers the offer's own pledge over a business-wide one", () => {
    const wide = pledge({ commitment_id: "w", offer_id: null });
    const own = pledge({ commitment_id: "o" });
    expect(pledgeForOffer([wide, own], "o1")?.commitment_id).toBe("o");
    expect(pledgeForOffer([wide, own], "o2")?.commitment_id).toBe("w");
    expect(pledgeForOffer([own], "o2")).toBeUndefined();
  });
});
