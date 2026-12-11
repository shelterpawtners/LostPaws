import { describe, expect, it } from "vitest";
import { qrNumber, toPetRecord } from "./pawsport-record";

describe("toPetRecord", () => {
  it("keeps a sparse record sparse: blank fields stay undefined", () => {
    const r = toPetRecord("pet-1", {
      edition: "standard",
      pawsport_number: "SP0002210",
      identity: { name: "Pepper", species: "cat", breed: " ", coat: null },
      care: { good_with_cats: true, tricks: "" },
      offers: { claims: [] },
    });
    expect(r.edition).toBe("standard");
    expect(r.identity).toMatchObject({ name: "Pepper", species: "Cat" });
    expect(r.identity.breed).toBeUndefined();
    expect(r.identity.coat).toBeUndefined();
    expect(r.care.goodWith).toEqual({
      dogs: undefined,
      cats: true,
      children: undefined,
    });
    expect(r.care.tricks).toBeUndefined();
    expect(r.certification).toBeUndefined();
    expect(r.guardian).toBeUndefined();
    expect(r.offers).toEqual([]);
  });

  it("chooses the edition only from the data", () => {
    expect(toPetRecord("p", { edition: "certified" }).edition).toBe(
      "certified",
    );
    expect(toPetRecord("p", { edition: "anything" }).edition).toBe("standard");
  });

  it("maps a claim to a stamp keyed by its claim code", () => {
    const r = toPetRecord("p", {
      offers: {
        claims: [
          {
            claim_code: "SPX-7KQ2-M4D",
            business_name: "Synthetic Grooming",
            benefit: { kind: "percent_off", percent_bps: 1500 },
            tier_applied: "certified",
            claimed_at: "2026-11-20T15:00:00Z",
            display_state: "claimed",
          },
        ],
      },
    });
    expect(r.offers[0]).toMatchObject({
      claimCode: "SPX-7KQ2-M4D",
      benefit: "15% off",
      exclusive: true,
      state: "claimed",
    });
    expect(r.offerTally).toEqual({ claimed: 1, redeemed: 0, open: 1 });
  });

  it("builds the readable QR No. from the name and PawsPort number", () => {
    expect(qrNumber("Biscuit", "SP0001847")).toBe("SHBI0001847");
    expect(qrNumber("Zoë", "SP0001001")).toBe("SHZO0001001");
    expect(qrNumber("8", "SP0001002")).toBe("SHXX0001002");
    expect(qrNumber("Biscuit", undefined)).toBeUndefined();
  });
});
