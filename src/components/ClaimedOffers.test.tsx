import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ClaimedOfferCard, type ClaimedOffer } from "./ClaimedOffers";

vi.mock("../lib/supabase", () => ({ supabase: null }));

const claim: ClaimedOffer = {
  claim_id: "claim-1",
  offer_id: "offer-1",
  offer_title: "Bath and brush",
  guardian_name: "Jamie R.",
  pet_name: "Juniper",
  claimed_at: "2026-12-10T15:00:00Z",
  expires_at: "2027-01-10T15:00:00Z",
  display_state: "claimed",
  redeemed_at: null as unknown as string,
  redeem_code: null as unknown as string,
};

const render = (changes: Partial<ClaimedOffer> = {}) =>
  renderToStaticMarkup(<ClaimedOfferCard claim={{ ...claim, ...changes }} />);

describe("ClaimedOfferCard", () => {
  it("names who claimed which offer, without a code or a button", () => {
    const markup = render();
    expect(markup).toContain("Bath and brush");
    expect(markup).toContain("Jamie R. for Juniper");
    expect(markup).toContain(">Claimed</span>");
    expect(markup).toContain("Use by");
    expect(markup).not.toContain("Code ");
    expect(markup).not.toContain("<button");
  });

  it("shows the code once the offer is used", () => {
    const markup = render({
      display_state: "redeemed",
      redeem_code: "K7QF-9M2X",
    });
    expect(markup).toContain(">Used</span>");
    expect(markup).toContain("Code K7QF-9M2X");
  });

  it("can mark only an open claim used, still without its code", () => {
    const card = (display_state: string) =>
      renderToStaticMarkup(
        <ClaimedOfferCard
          claim={{ ...claim, display_state }}
          onMark={() => {}}
        />,
      );
    expect(card("claimed")).toContain("Mark as used</button>");
    expect(card("claimed")).not.toContain("Code ");
    for (const state of ["expired", "redeemed", "reversed", "cancelled"])
      expect(card(state)).not.toContain("<button");
  });

  it("leaves the pet out of a Human offer", () => {
    expect(render({ pet_name: null as unknown as string })).toContain(
      "<p>Jamie R.</p>",
    );
  });
});
