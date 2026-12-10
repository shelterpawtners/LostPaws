import { BadgeCheck, KeyRound, Lock, ShieldCheck, Store } from "lucide-react";
import { FutureOutline, type OutlineSection } from "./FutureOutline";

const sections: OutlineSection[] = [
  {
    heading: "How eligibility is earned",
    icon: BadgeCheck,
    summary:
      "ShelterCARD eligibility is planned to come from one thing: a verified shelter adoption.",
    items: [
      "Adopt a pet from a participating shelter or rescue.",
      "The shelter confirms the adoption for that pet.",
      "The pet becomes a Certified Shelter Pet on its Digital Pet Passport.",
      "Guardian access to the core platform stays free.",
    ],
  },
  {
    heading: "How verification works",
    icon: ShieldCheck,
    summary:
      "The shelter, not the Guardian, is planned to be the source of the adoption record.",
    items: [
      "The shelter sends or confirms the adoption through an authorized channel.",
      "We keep the source record and where it came from, so it can be checked.",
      "Conflicting or unclear records are reviewed before eligibility is granted.",
      "A Guardian can see the verification status on the pet's passport.",
    ],
  },
  {
    heading: "What ShelterCARD is planned to unlock",
    icon: Store,
    summary:
      "Access to the Certified Shelter Pet Discounted Marketplace, where adoption-exclusive offers appear when available.",
    items: [
      "Adoption-exclusive offers from participating businesses, subject to availability and terms.",
      "Each offer shows its own eligibility, dates and terms before you use it.",
      "General offers remain open to everyone under their own terms.",
      "Longer-term savings through the pet's life are a goal, not a present promise.",
    ],
  },
  {
    heading: "One pet, one identity",
    icon: KeyRound,
    summary:
      "ShelterCARD is planned to attach to the pet's single Digital Pet Passport, not to a separate account.",
    items: [
      "The Digital Shelter Report Card and the Digital Pet Passport share one pet identity.",
      "Eligibility follows the pet's verified adoption record.",
      "Guardianship and access are managed separately from pet data.",
    ],
  },
  {
    heading: "Privacy",
    icon: Lock,
    summary:
      "Verification is planned to share only what a business needs to honour an offer.",
    items: [
      "Businesses see that a pet is eligible, not the pet's clinical history.",
      "Clinical history stays out of marketing.",
      "We collect only the data needed to verify the adoption.",
    ],
  },
];

export function ShelterCardPage() {
  return (
    <FutureOutline
      eyebrow="ShelterCARD"
      title="Adoption-earned savings, verified by the shelter"
      lead="ShelterCARD is the planned eligibility pass for adopted shelter pets. A verified shelter adoption is planned to unlock the Certified Shelter Pet Discounted Marketplace."
      status="Planned"
      sections={sections}
      primary={{ label: "Create a free account", to: "/register" }}
      secondary={{ label: "Browse the marketplace", to: "/marketplace" }}
      related={[
        { label: "Digital Pet Passport", to: "/passport" },
        { label: "Learn about savings", to: "/learn" },
        { label: "Shelters", to: "/shelters" },
        { label: "Support", to: "/support" },
      ]}
    />
  );
}
