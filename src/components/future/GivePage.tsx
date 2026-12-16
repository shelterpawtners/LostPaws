import {
  Building2,
  HandCoins,
  HandHeart,
  HeartHandshake,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { FutureOutline } from "./FutureOutline";

/**
 * Outline for planned giving. Nothing here moves money: a commitment is a
 * pledge, not a payment, until a payment processor is selected and approved.
 */
export function GivePage() {
  return (
    <FutureOutline
      eyebrow="Giving"
      title="Shelter support, funded by people who choose to help"
      lead="We plan a simple, open way for participating businesses, Hero Pawtners and, later, Guardians to support shelters. Until a payment processor is selected, every commitment is recorded as a pledge, not a payment."
      status="Planned"
      sections={[
        {
          heading: "How businesses fund shelter support",
          icon: Building2,
          summary:
            "Participating businesses could choose to direct part of their participation toward shelter support.",
          items: [
            "Each business sets its own commitment and terms",
            "Commitments name the shelter or program they support",
            "Shelters see what was committed to them and when",
          ],
        },
        {
          heading: "Hero Pawtner pledges",
          icon: HeartHandshake,
          summary:
            "Hero Pawtners could make a public pledge to support shelter pets in their community.",
          items: [
            "A pledge states what the business intends to give and for how long",
            "Pledges show on the Hero Pawtner profile only after the business approves the wording",
            "Pledge status is shown plainly: pledged, fulfilled or withdrawn",
          ],
        },
        {
          heading: "Pledge, not payment",
          icon: HandCoins,
          summary:
            "No money moves through ShelterPawtners until a payment processor is selected and approved.",
          items: [
            "A pledge records intent; it does not charge a card or bank account",
            "Any payment would be made directly to the shelter, or through an approved processor later",
            "We will say clearly when online payments become available",
          ],
        },
        {
          heading: "Future Guardian giving",
          icon: HandHeart,
          summary:
            "Guardians could later choose to give back to the shelter they adopted from.",
          items: [
            "Optional, never required to use the free Guardian platform",
            "Guardians pick the shelter and the amount",
            "Giving stays separate from pet records and clinical history",
          ],
        },
        {
          heading: "Clear records",
          icon: ReceiptText,
          summary: "Every commitment keeps a history that can be checked.",
          items: [
            "Each pledge keeps who committed, to whom, when and any change",
            "Amounts are recorded exactly, in whole cents",
            "Totals are published only when they can be supported by records",
          ],
        },
        {
          heading: "Trust and privacy",
          icon: ShieldCheck,
          summary: "Giving should never cost anyone their privacy.",
          items: [
            "Givers choose whether their name is shown",
            "We collect only what a pledge or receipt needs",
            "Shelter affiliation and outcome claims are shown only when verified",
          ],
        },
      ]}
      primary={{ label: "Become a Hero Pawtner", to: "/hero-vendor" }}
      secondary={{ label: "Learn how it works", to: "/learn" }}
      related={[
        { label: "Hero Pawtners", to: "/hero-vendor" },
        { label: "Shelters", to: "/shelters" },
        { label: "For businesses", to: "/partners" },
        { label: "Support", to: "/support" },
      ]}
    />
  );
}
