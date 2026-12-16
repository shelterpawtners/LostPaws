import {
  BellRing,
  Building2,
  Lock,
  MapPinned,
  PawPrint,
  Search,
} from "lucide-react";
import { FutureOutline, type OutlineSection } from "./FutureOutline";

const sections: OutlineSection[] = [
  {
    heading: "Report a lost pet from the pet profile",
    icon: PawPrint,
    summary:
      "A Guardian starts a lost-pet report from the pet's Digital Pet Passport, so the photo, description and identifiers are already filled in.",
    items: [
      "Choose which Passport details appear on the public alert",
      "Add when and roughly where the pet was last seen",
      "Mark the pet as home again with one action, which closes the alert",
    ],
  },
  {
    heading: "Found-pet reports",
    icon: Search,
    summary:
      "Anyone who finds a pet can describe it and share a photo without needing an account.",
    items: [
      "Simple found-pet form with photo, description and general area",
      "Suggested possible matches against open lost-pet alerts",
      "Contact goes through the platform, so personal details stay private",
    ],
  },
  {
    heading: "Shelter alert sharing",
    icon: Building2,
    summary:
      "Participating shelters could receive alerts for their area and check animals in their care against open reports.",
    items: [
      "Shelters choose whether and where they receive alerts",
      "Shelter staff can flag a possible match for the Guardian to review",
      "Each alert keeps a record of who shared it and when",
    ],
  },
  {
    heading: "Alerts and notifications",
    icon: BellRing,
    items: [
      "Guardians choose how they hear about possible matches",
      "Community members can opt in to alerts near them",
      "Alerts expire or close so old reports do not linger",
    ],
  },
  {
    heading: "Location privacy",
    icon: MapPinned,
    summary:
      "Location data is used only to help reunite a pet with its Guardian.",
    items: [
      "Public alerts show an approximate area, never a home address",
      "Exact locations are shared only with the people a Guardian approves",
      "Location details are removed when a report closes",
    ],
  },
  {
    heading: "Data and consent",
    icon: Lock,
    items: [
      "Guardian identity stays separate from the pet's public alert",
      "No lost or found report is used for marketing",
      "Guardians can delete a report and its details at any time",
    ],
  },
];

export function LostFoundPage() {
  return (
    <FutureOutline
      eyebrow="Lost and found"
      title="Help lost pets get home"
      lead="LostPaws lost and found alerts are planned to connect Guardians, finders and shelters quickly, using the pet's Passport while keeping people's locations private."
      status="Planned"
      sections={sections}
      primary={{ label: "Create a free pet profile", to: "/register" }}
      secondary={{ label: "Get support", to: "/support" }}
      related={[
        { label: "Digital Pet Passport", to: "/passport" },
        { label: "Shelters", to: "/shelters" },
        { label: "Learn", to: "/learn" },
        { label: "FAQ", to: "/faq" },
      ]}
    />
  );
}
