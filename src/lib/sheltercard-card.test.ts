import { describe, expect, it } from "vitest";
import { toPetRecord } from "../components/pawsport/pawsport-record";
import {
  cardNumber,
  cardQrUrl,
  filledPunches,
  punchSummary,
  punchTrack,
  shelterInitials,
  toPublicCard,
  isFoundingAccount,
  toShelterCard,
} from "./sheltercard-card";

describe("ShelterCARD punches", () => {
  it.each([
    [0, 0, 1],
    [1, 1, 1],
    [4, 4, 1],
    [5, 5, 1],
    [9, 9, 1],
    [10, 10, 1],
    [11, 1, 2],
    [20, 10, 2],
    [100, 10, 10],
  ])("%i redeemed shows %i punches on card %i", (n, filled, card) => {
    expect(filledPunches(n)).toBe(filled);
    expect(cardNumber(n)).toBe(card);
  });

  it("marks every fifth filled punch as a milestone", () => {
    expect(punchTrack(7)).toEqual([
      "filled",
      "filled",
      "filled",
      "filled",
      "milestone",
      "filled",
      "filled",
      "empty",
      "empty",
      "empty",
    ]);
    expect(punchTrack(10).filter((p) => p === "milestone")).toHaveLength(2);
    expect(punchTrack(0).every((p) => p === "empty")).toBe(true);
  });

  it("says the count in words", () => {
    expect(punchSummary({ filled: 3, card: 1 })).toBe("3 of 10 punches");
    expect(punchSummary({ filled: 1, card: 2 })).toBe(
      "1 of 10 punches on card 2",
    );
  });
});

describe("ShelterCARD card model", () => {
  const base = {
    edition: "certified",
    pawsport_number: "SP0001847",
    identity: { name: "Biscuit", species: "dog", breed: "Weimaraner mix" },
    certification: {
      code: "SC-4F7A-21QX",
      issued_at: "2026-11-08T15:00:00Z",
      shelter_name: "Synthetic County Animal Shelter",
      status: "active",
    },
    offers: {
      claims: [
        { claim_code: "A", display_state: "redeemed" },
        { claim_code: "B", display_state: "redeemed" },
        { claim_code: "C", display_state: "claimed" },
      ],
    },
  };

  it("maps a certified record", () => {
    const card = toShelterCard(toPetRecord("p", base), {
      guardianName: " Alex Rivera ",
    });
    expect(card).toMatchObject({
      status: "certified",
      petName: "Biscuit",
      petLine: "Dog, weimaraner mix",
      shelter: "Synthetic County Animal Shelter",
      shelterInitials: "SC",
      confirmed: "8 Nov 2026",
      guardianName: "Alex Rivera",
      code: "SC-4F7A-21QX",
      redeemed: 2,
      filled: 2,
      card: 1,
    });
  });

  it("is pending without a certificate and withdrawn when revoked", () => {
    expect(
      toShelterCard(
        toPetRecord("p", {
          ...base,
          edition: "standard",
          certification: null,
        }),
      ).status,
    ).toBe("pending");
    expect(
      toShelterCard(
        toPetRecord("p", {
          ...base,
          certification: { ...base.certification, status: "revoked" },
        }),
      ).status,
    ).toBe("withdrawn");
  });

  const row = {
    status: "certified",
    certificate_code: "SC-4F7A-21QX",
    shelter_name: "Synthetic County Animal Shelter",
    issued_on: "2026-11-08",
    pet_name: "Biscuit",
    species: "dog",
    breed: "Weimaraner mix",
  };

  it("maps the public card without Guardian, photo or offer activity", () => {
    const card = toPublicCard(row);
    expect(card).toMatchObject({
      status: "certified",
      model: {
        petName: "Biscuit",
        petLine: "Dog, weimaraner mix",
        shelter: "Synthetic County Animal Shelter",
        confirmed: "8 Nov 2026",
        code: "SC-4F7A-21QX",
        punches: [],
      },
    });
    const model = "model" in card ? card.model : undefined;
    expect(model?.guardianName).toBeUndefined();
    expect(model?.photoSrc).toBeUndefined();
  });

  it("says adopted only when the check says so", () => {
    const adopted = (value?: boolean) => {
      const card = toPublicCard({ ...row, adopted: value });
      return "model" in card ? card.model.adopted : undefined;
    };
    expect([adopted(true), adopted(false), adopted()]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("never reads a surprise as a pass", () => {
    expect(toPublicCard(undefined).status).toBe("unknown");
    expect(toPublicCard({ ...row, status: "unknown" }).status).toBe("unknown");
    expect(toPublicCard({ ...row, status: "active" }).status).toBe("unknown");
    expect(toPublicCard({ ...row, status: "withdrawn" }).status).toBe(
      "withdrawn",
    );
  });

  it("builds initials and the QR target", () => {
    expect(shelterInitials("Royal Oak Animal Shelter")).toBe("RO");
    expect(shelterInitials("The Shelter")).toBe("TS");
    expect(shelterInitials(undefined)).toBe("S");
    expect(cardQrUrl("https://x.test/", "SC-4F7A-21QX")).toBe(
      "https://x.test/verify/SC-4F7A-21QX",
    );
    expect(cardQrUrl("https://x.test", "SC-1", "/LostPaws/")).toBe(
      "https://x.test/LostPaws/verify/SC-1",
    );
  });
});

describe("isFoundingAccount", () => {
  it("counts accounts made through the end of 2027, US Eastern", () => {
    expect(isFoundingAccount("2026-08-01T12:00:00Z")).toBe(true);
    expect(isFoundingAccount("2028-01-01T04:59:59Z")).toBe(true);
    expect(isFoundingAccount("2028-01-01T05:00:00Z")).toBe(false);
    expect(isFoundingAccount(undefined)).toBe(false);
  });
});
