/**
 * ShelterCARD card model (issue 610 P1, D-053). Turns the pet record that
 * `pawsport_view` returns into what the locked card design shows: the front
 * (pet name, "Adopted from", lockup, CARD line, ten house punches) and the back
 * (photo, badge, details, QR, shelter strip). Pure: no React, no network.
 */
import type { PetRecord } from "../components/pawsport/pawsport-record";

export const PUNCHES_PER_CARD = 10;
/** Every fifth punch on a card is a milestone (D10): drawn in violet. */
export const MILESTONE_EVERY = 5;

export type PunchState = "empty" | "filled" | "milestone";

/**
 * How many punches the current card shows for `redeemed` offers. A full card
 * stays full (10 shows 10, not an empty card); the 11th starts card 2.
 */
export function filledPunches(redeemed: number) {
  const n = Math.max(0, Math.floor(redeemed));
  return n === 0 ? 0 : ((n - 1) % PUNCHES_PER_CARD) + 1;
}

/** Which card (1, 2, 3…) the punches are on. */
export function cardNumber(redeemed: number) {
  const n = Math.max(0, Math.floor(redeemed));
  return n === 0 ? 1 : Math.floor((n - 1) / PUNCHES_PER_CARD) + 1;
}

export function punchTrack(redeemed: number): PunchState[] {
  const filled = filledPunches(redeemed);
  return Array.from({ length: PUNCHES_PER_CARD }, (_, i) => {
    const n = i + 1;
    if (n > filled) return "empty";
    return n % MILESTONE_EVERY === 0 ? "milestone" : "filled";
  });
}

/** One or two letters for a shelter's badge until its logo is on file. */
export function shelterInitials(name?: string) {
  const words = (name ?? "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(the|of|and|for|animal|shelter|rescue)$/i.test(w));
  const letters = (words.length ? words : (name ?? "").split(/\s+/))
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  return letters || "S";
}

/**
 * Where the QR on the back points. D6 names the ShelterCARD pet page as the
 * target; its public layer (P1b) is not built yet, so until it ships the QR
 * opens the public adoption check for the printed SC code, which anyone at a
 * counter can open without signing in.
 */
export function cardQrUrl(origin: string, code: string, base = "/") {
  const path = `${base.replace(/\/$/, "")}/verify/${encodeURIComponent(code)}`;
  return `${origin.replace(/\/$/, "")}${path}`;
}

export type CardStatus = "certified" | "pending" | "withdrawn";

/**
 * A community edition of a Guardian's card (owner ask 2026-12-17): the city or
 * neighborhood program the card belongs to and its local shelter. Shown on the
 * front under the pet's name. When the pet's own adoption shelter is known it
 * keeps the "Adopted from" spot; otherwise the local shelter fills it, labeled
 * as the local shelter so the card never claims an adoption it can't show.
 */
export type CardEdition = {
  /** "Royal Oak edition". */
  label: string;
  /** Public name of the community's shelter. */
  shelter: string;
  shelterInitials: string;
  /** The shelter's logo, only where the owner has decided to show it. */
  shelterLogoSrc?: string;
};

export type ShelterCardModel = {
  status: CardStatus;
  petName: string;
  /** "Dog, Weimaraner mix". */
  petLine?: string;
  shelter?: string;
  /** Where the pet came from when no adoption shelter is known ("Rescued in Detroit"). */
  origin?: string;
  shelterInitials: string;
  shelterLogoSrc?: string;
  confirmed?: string;
  guardianName?: string;
  /** The SC certificate code, printed on the back (D7). */
  code?: string;
  photoSrc?: string;
  redeemed: number;
  filled: number;
  card: number;
  punches: PunchState[];
  edition?: CardEdition;
};

export function toShelterCard(
  record: PetRecord,
  extra: {
    guardianName?: string;
    photoSrc?: string;
    shelterLogoSrc?: string;
  } = {},
): ShelterCardModel {
  const cert = record.certification;
  const status: CardStatus = !cert
    ? "pending"
    : cert.revoked
      ? "withdrawn"
      : record.edition === "certified"
        ? "certified"
        : "pending";
  const species = record.identity.species;
  const breed = record.identity.breed;
  const petLine =
    species && breed
      ? `${species}, ${breed.charAt(0).toLowerCase()}${breed.slice(1)}`
      : (species ?? breed);
  const redeemed = record.offerTally.redeemed;
  return {
    status,
    petName: record.identity.name,
    petLine,
    shelter: cert?.shelter,
    shelterInitials: shelterInitials(cert?.shelter),
    shelterLogoSrc: extra.shelterLogoSrc,
    confirmed: cert?.issued || undefined,
    guardianName: extra.guardianName?.trim() || undefined,
    code: cert?.code,
    photoSrc: extra.photoSrc,
    redeemed,
    filled: filledPunches(redeemed),
    card: cardNumber(redeemed),
    punches: punchTrack(redeemed),
  };
}

/** The punch count in words, for the card's text alternative and the page. */
export function punchSummary(model: Pick<ShelterCardModel, "filled" | "card">) {
  const of = `${model.filled} of ${PUNCHES_PER_CARD} punches`;
  return model.card > 1 ? `${of} on card ${model.card}` : of;
}
