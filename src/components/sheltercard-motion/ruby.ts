/**
 * Ruby's demo ShelterCARD (owner ask 2026-12-17). Ruby is the ShelterPawtners
 * family dog, so community pages can show how a real card would look and work.
 * Only what the owner has confirmed goes here: her name and the photos he sent
 * (2026-12-17, cropped to Ruby alone). Breed, adoption shelter and date stay
 * empty until the owner supplies them, and the card stays
 * "pending" (no Certified Shelter Pet badge) until her adoption is verified
 * through the normal flow. Offers are samples: no real business appears
 * without a written agreement (D11, D12 on issue 610).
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
export const RUBY_PHOTO = "/images/ruby/ruby-card.webp";
/** A small cut-out of Ruby for headings. */
export const RUBY_AVATAR = "/images/ruby/ruby-avatar.webp";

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
    petLine: "Dog",
    shelterInitials: shelterInitials(shelter),
    code: "SC-DEMO-RUBY",
    photoSrc,
    redeemed,
    filled: filledPunches(redeemed),
    card: cardNumber(redeemed),
    punches: punchTrack(redeemed),
    edition: {
      label: `${community} edition`,
      shelter,
      shelterInitials: shelterInitials(shelter),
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
