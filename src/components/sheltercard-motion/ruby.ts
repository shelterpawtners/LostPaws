/**
 * Ruby's example ShelterCARD (owner asks 2026-12-17). Ruby is the
 * ShelterPawtners family dog, so the app and site can show how a real card
 * looks and works. Only what the owner has told us goes here: her name, age,
 * breed mix, the photos he sent (cropped to Ruby alone) and where she came
 * from. Her health details stay off the card and out of the repo; the one
 * personalized offer only says it meets a low-fat treat limit. Adoption date
 * stays empty, and the card stays "pending" (no Certified Shelter
 * Pet badge) until an adoption is verified through the normal flow. Offers are
 * samples: no real business appears without a written agreement (D11, D12 on
 * issue 610).
 */
import {
  cardNumber,
  filledPunches,
  punchTrack,
  shelterInitials,
  type ShelterCardModel,
} from "../../lib/sheltercard-card";
import { SAMPLE_OFFERS, type FolioOffer } from "./demo";

export const RUBY_NAME = "Ruby";

/** Ruby's card photo (background removed, cropped to her head and bandana). */
export const RUBY_PHOTO = `${import.meta.env.BASE_URL}images/ruby/ruby-card.webp`;
/** A small cut-out of Ruby for headings. */
export const RUBY_AVATAR = `${import.meta.env.BASE_URL}images/ruby/ruby-avatar.webp`;

/**
 * Where Ruby came from (owner, 2026-12-17): a family on its way to the Detroit
 * shelter handed her to the ShelterPawtners family. UNCONFIRMED: the owner will
 * confirm it later. She wasn't adopted from a shelter, so no shelter is named
 * as her adoption shelter.
 */
export const RUBY_ORIGIN = "Rescued in Detroit";

/** Owner, 2026-12-17: 11 years old, pit bull and treeing walker coonhound mix. */
export const RUBY_PET_LINE = "Pit bull and coonhound mix, 11 years";

/**
 * Logos the owner has decided to show on Ruby's edition cards, by community
 * (owner, 2026-12-17: the Royal Oak Animal Shelter logo on her Royal Oak card,
 * pending the shelter's permission). Empty until the logo file is supplied;
 * the card shows the shelter's initials meanwhile. Delete an entry to drop it.
 */
export const RUBY_EDITION_LOGOS: Record<string, string | undefined> = {
  "Royal Oak": undefined,
};

/** Ruby's card in a community edition. Pass `photoSrc` to show her photo. */
export function rubyCard({
  community,
  shelter,
  redeemed = 3,
  photoSrc,
}: {
  /** "Royal Oak". */
  community: string;
  /** Public name of the community's shelter. */
  shelter: string;
  redeemed?: number;
  photoSrc?: string;
}): ShelterCardModel {
  return {
    status: "pending",
    petName: RUBY_NAME,
    petLine: RUBY_PET_LINE,
    origin: RUBY_ORIGIN,
    shelterInitials: shelterInitials(shelter),
    code: "SC-RUBY-0001",
    photoSrc,
    redeemed,
    filled: filledPunches(redeemed),
    card: cardNumber(redeemed),
    punches: punchTrack(redeemed),
    edition: {
      label: `${community} edition`,
      shelter,
      shelterInitials: shelterInitials(shelter),
      shelterLogoSrc: RUBY_EDITION_LOGOS[community],
    },
  };
}

/** Sample offers for a community edition booklet: three pages of two. */
export const COMMUNITY_SAMPLE_OFFERS: FolioOffer[] = [
  ...SAMPLE_OFFERS,
  {
    id: "daycare",
    business: "Sample Dog Daycare",
    reward: "First day of daycare free",
    detail: "New clients, one per pet",
  },
  {
    id: "vet",
    business: "Sample Vet Clinic",
    reward: "$25 off a first wellness exam",
    detail: "One per pet",
  },
];

/**
 * Ruby's own booklet: the community samples with one personalized offer first.
 * Owner, 2026-12-17: treats recommended for Ruby must be 3% crude fat or less.
 * This tag hints at the personalized-offer matching to be built later.
 */
export const RUBY_OFFERS: FolioOffer[] = [
  {
    id: "lowfat-treats",
    business: "Sample Pet Bakery",
    reward: "20% off low-fat training treats",
    detail: "3% crude fat or less",
    fit: `Fits ${RUBY_NAME}’s diet`,
  },
  ...COMMUNITY_SAMPLE_OFFERS.filter((o) => o.id !== "bakery"),
];

/** Sample give-back shown beside Ruby's card: $1 for each redemption. */
export function rubyGiveBack(shelter: string, redeemed = 3) {
  return {
    label: `Sample give-back to ${shelter}`,
    startCents: redeemed * 100,
    perRedeemCents: 100,
  };
}
