/**
 * Sample data for the ShelterCARD motion pieces (showcases, home hero, the
 * preview page). Names are placeholders on purpose: no real shelter or
 * business appears until there is a written agreement (D11, D12 on issue 610).
 */
import {
  cardNumber,
  filledPunches,
  PUNCHES_PER_CARD,
  punchTrack,
  type ShelterCardModel,
} from "../../lib/sheltercard-card";

export type FolioOffer = {
  id: string;
  business: string;
  reward: string;
  detail: string;
  /**
   * A personalized match for this pet, such as a diet limit the offer meets.
   * Shown as a tag on the offer.
   */
  fit?: string;
};

export const SAMPLE_OFFERS: FolioOffer[] = [
  {
    id: "groom",
    business: "Sample Groomer",
    reward: "15% off a first full groom",
    detail: "One per pet",
  },
  {
    id: "supply",
    business: "Sample Pet Supply",
    reward: "$5 off a $25 purchase",
    detail: "Up to 2 per Guardian",
  },
  {
    id: "train",
    business: "Sample Training Studio",
    reward: "Free first puppy class",
    detail: "One per pet",
  },
  {
    id: "bakery",
    business: "Sample Pet Bakery",
    reward: "Free treat on your pet's adoption day",
    detail: "Once a year",
  },
];

/**
 * The booklet's edition line. The refresh period is not set yet (weekly or
 * monthly is still being tested), so pages take the wording as a prop.
 */
export const SAMPLE_EDITION = "New offers this week";

/** A certified sample card with `redeemed` offers punched. */
export function sampleCard(
  redeemed = 4,
  petName = "Biscuit",
): ShelterCardModel {
  return {
    status: "certified",
    petName,
    petLine: "Dog, terrier mix",
    shelter: "Hometown Animal Shelter",
    shelterInitials: "HA",
    confirmed: "Dec 1, 2026",
    guardianName: "Sam",
    code: "SC-SAMPLE-01",
    redeemed,
    filled: filledPunches(redeemed),
    card: cardNumber(redeemed),
    punches: punchTrack(redeemed),
  };
}

/** Index (0-9) of the punch the next redemption fills, and whether it is a milestone. */
export function nextPunch(redeemed: number) {
  const filled = filledPunches(redeemed + 1);
  const index = filled - 1;
  return {
    index,
    milestone: filled % 5 === 0,
    newCard: redeemed > 0 && filledPunches(redeemed) === PUNCHES_PER_CARD,
  };
}

/** The sentence screen readers hear after a punch. */
export function punchAnnouncement(redeemed: number) {
  const filled = filledPunches(redeemed);
  const card = cardNumber(redeemed);
  const where = card > 1 ? ` on card ${card}` : "";
  const base = `Offer redeemed. Punch ${filled} of ${PUNCHES_PER_CARD}${where}.`;
  return filled % 5 === 0 ? `${base} Milestone reached.` : base;
}
