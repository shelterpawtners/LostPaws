/**
 * ShelterCARD card model (issue 610 P1, D-053). Turns the pet record that
 * `pawsport_view` returns into what the locked card design shows: the front
 * (pet name, "Adopted from", lockup, CARD line, ten house punches) and the back
 * (photo, badge, details, QR, shelter strip). Pure: no React, no network.
 */
import {
  formatDate,
  type PetRecord,
} from "../components/pawsport/pawsport-record";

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
 * Where the QR on the back points: the public ShelterCARD pet page (D6), opened
 * by the printed SC code. The code, not the pet's id, because a code belongs to
 * one adoption: after a pet is rehomed, an old card must show "withdrawn", and
 * a pet address would show the new adoption instead.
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

/**
 * Founding Guardians are accounts made before this moment: the end of 2027,
 * US Eastern time. The closing date is not final, so it lives only here.
 */
export const FOUNDING_ACCOUNTS_END = "2028-01-01T00:00:00-05:00";

export function isFoundingAccount(createdAt: string | undefined) {
  return Date.parse(createdAt ?? "") < Date.parse(FOUNDING_ACCOUNTS_END);
}

export type ShelterCardModel = {
  status: CardStatus;
  petName: string;
  /** "Dog, Weimaraner mix". */
  petLine?: string;
  shelter?: string;
  /** Public card only: the pet has left the shelter with a Guardian. */
  adopted?: boolean;
  /** Where the pet came from when no adoption shelter is known ("Rescued in Detroit"). */
  origin?: string;
  shelterInitials: string;
  shelterLogoSrc?: string;
  confirmed?: string;
  guardianName?: string;
  /** The Guardian viewing their own card is a founding Guardian. */
  founding?: boolean;
  /** The SC certificate code, printed on the back (D7). */
  code?: string;
  photoSrc?: string;
  redeemed: number;
  filled: number;
  card: number;
  punches: PunchState[];
  edition?: CardEdition;
};

/** "Dog, weimaraner mix". */
function petLine(species?: string | null, breed?: string | null) {
  const kind = species
    ? species.charAt(0).toUpperCase() + species.slice(1)
    : undefined;
  return kind && breed
    ? `${kind}, ${breed.charAt(0).toLowerCase()}${breed.slice(1)}`
    : (kind ?? breed ?? undefined);
}

export function toShelterCard(
  record: PetRecord,
  extra: {
    guardianName?: string;
    founding?: boolean;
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
  const redeemed = record.offerTally.redeemed;
  return {
    status,
    petName: record.identity.name,
    petLine: petLine(species, breed),
    shelter: cert?.shelter,
    shelterInitials: shelterInitials(cert?.shelter),
    shelterLogoSrc: extra.shelterLogoSrc,
    confirmed: cert?.issued || undefined,
    founding: extra.founding,
    guardianName: extra.guardianName?.trim() || undefined,
    code: cert?.code,
    photoSrc: extra.photoSrc,
    redeemed,
    filled: filledPunches(redeemed),
    card: cardNumber(redeemed),
    punches: punchTrack(redeemed),
  };
}

/** The one row `public_sheltercard` returns (issue 610 P1b). */
export type PublicCardRow = {
  status: string;
  certificate_code: string | null;
  shelter_name: string | null;
  issued_on: string | null;
  pet_name: string | null;
  species: string | null;
  breed: string | null;
  /** False while the pet is still in the shelter's care. */
  adopted?: boolean | null;
};

export type PublicCard =
  | { status: "unknown" }
  | { status: "certified" | "withdrawn"; model: ShelterCardModel };

/**
 * The public layer's card. Anything that isn't a clear "certified" or
 * "withdrawn" reads as unknown, so a surprise never looks like a pass. No
 * Guardian, no photo, and no punches: offer activity is the Guardian's own.
 */
export function toPublicCard(row: PublicCardRow | undefined): PublicCard {
  const status = row?.status;
  if (!row || (status !== "certified" && status !== "withdrawn"))
    return { status: "unknown" };
  return {
    status,
    model: {
      status,
      petName: row.pet_name?.trim() || "",
      petLine: petLine(row.species, row.breed),
      shelter: row.shelter_name ?? undefined,
      adopted: row.adopted === true,
      shelterInitials: shelterInitials(row.shelter_name ?? undefined),
      confirmed: formatDate(row.issued_on),
      code: row.certificate_code ?? undefined,
      redeemed: 0,
      filled: 0,
      card: 1,
      punches: [],
    },
  };
}

/** The punch count in words, for the card's text alternative and the page. */
export function punchSummary(model: Pick<ShelterCardModel, "filled" | "card">) {
  const of = `${model.filled} of ${PUNCHES_PER_CARD} punches`;
  return model.card > 1 ? `${of} on card ${model.card}` : of;
}
