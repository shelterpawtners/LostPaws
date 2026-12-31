import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { GiveBackTotalsView } from "./GiveBackTotals";
import { OfferGiveBackBlock, offerGiveBackView } from "./OfferGiveBack";
import {
  csvAmount,
  settlementCsv,
  SettlementTable,
  type SettlementRow,
} from "./GiveBackSettlementReport";

const row = {
  partner_organization_id: "p1",
  donation_recipient_id: "r1",
  partner_name: "Main Street Pet Supply",
  amount_minor: 100,
  monthly_cap_minor: 10000,
  starts_on: "2026-12-01",
  ends_on: "2026-12-31",
  recipient_name: "Royal Oak Civic Foundation",
  recipient_designation: "for the Royal Oak Animal Shelter",
  giving_partner_name: "Every.org",
};

describe("offer give-back block", () => {
  it("leads with the 5A line and carries the whole disclosure", () => {
    const view = offerGiveBackView(row);
    expect(view.headline).toBe(
      "Main Street Pet Supply gives $1 for each ShelterCARD reward used, up to $100 a month",
    );
    const html = renderToStaticMarkup(<OfferGiveBackBlock view={view} />);
    expect(html).toContain('aria-label="Gives back"');
    expect(html).toContain(
      "Status: Pledged · Paid to Every.org · Granted · Confirmed by the recipient.",
    );
  });
});

describe("offer to shelter link (GB-3, issue 695)", () => {
  it("links the offer to the shelter that receives the gift", () => {
    const view = offerGiveBackView({
      ...row,
      recipient_listing_id: "listing-1",
    });
    expect(view.recipient.path).toBe(
      "/directory?browse=listings&listing=listing-1",
    );
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <OfferGiveBackBlock view={view} />
      </MemoryRouter>,
    );
    expect(html).toContain(
      "Meet Royal Oak Civic Foundation, this reward’s backup shelter or rescue",
    );
  });

  it("shows no link when the shelter has no public page", () => {
    const view = offerGiveBackView(row);
    expect(view.recipient.path).toBeNull();
    expect(
      renderToStaticMarkup(<OfferGiveBackBlock view={view} />),
    ).not.toContain("<a ");
  });
});

describe("Pawtner totals", () => {
  it("separates pledged from confirmed and never calls a pledge given", () => {
    const html = renderToStaticMarkup(
      <GiveBackTotalsView
        totals={{
          currency_code: "USD",
          pledged_minor: 4500,
          paid_to_giving_partner_minor: 2500,
          confirmed_minor: 0,
        }}
      />,
    );
    expect(html).toContain("<dt>Pledged</dt><dd>$45</dd>");
    expect(html).toContain("<dt>Confirmed by the recipient</dt><dd>$0</dd>");
    expect(html).toContain("Pledged is not given.");
  });
});

describe("settlement report", () => {
  const rows: SettlementRow[] = [
    {
      partner_organization_id: "p2",
      donation_recipient_id: "r1",
      partner_name: 'Main "Street"',
      recipient_name: "Royal Oak Civic Foundation",
      recipient_designation: null,
      statement_month: "2026-03-01",
      accrued_minor: 1000,
      carried_in_minor: 1000,
      statement_minor: 2000,
      settlement_status: "due",
      due_on: "2026-04-10",
      paid_minor: 0,
      outstanding_minor: 2000,
    },
    {
      partner_organization_id: "p1",
      donation_recipient_id: "r1",
      partner_name: "Cafe",
      recipient_name: "Royal Oak Civic Foundation",
      recipient_designation: null,
      statement_month: "2026-12-01",
      accrued_minor: -1000,
      carried_in_minor: 0,
      statement_minor: -1000,
      settlement_status: "credit_carried_forward",
      due_on: null,
      paid_minor: 0,
      outstanding_minor: 0,
    },
  ];
  it("formats signed cents without floating point", () => {
    expect(csvAmount(2000)).toBe("20.00");
    expect(csvAmount(-1005)).toBe("-10.05");
    expect(csvAmount(7)).toBe("0.07");
  });
  it("exports one escaped line per Pawtner and recipient", () => {
    const csv = settlementCsv(rows).split("\r\n");
    expect(csv[1]).toBe(
      '"Main ""Street""","Royal Oak Civic Foundation","2026-03-01","10.00","10.00","20.00","Due","2026-04-10","0.00","20.00"',
    );
    expect(csv[2]).toContain('"Credit carried forward",""');
  });
  it("renders a captioned table and an empty state", () => {
    expect(renderToStaticMarkup(<SettlementTable rows={rows} />)).toContain(
      "<caption>Monthly give-back statement</caption>",
    );
    expect(renderToStaticMarkup(<SettlementTable rows={[]} />)).toContain(
      "No give-back pledges for this month.",
    );
  });
});
