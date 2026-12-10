import {
  BadgeCheck,
  ClipboardList,
  Eye,
  HeartPulse,
  KeyRound,
  PawPrint,
} from "lucide-react";
import { FutureOutline } from "./FutureOutline";

/**
 * Outline for the planned Digital Shelter Report Card: the shelter-confirmed
 * record that starts a pet's identity at adoption and carries into the
 * single Digital Pet Passport.
 */
export function ShelterReportCardPage() {
  return (
    <FutureOutline
      eyebrow="Digital Shelter Report Card"
      title="A shelter-confirmed start to every adopted pet's story"
      lead="The Report Card is the record a shelter or rescue keeps while a pet is in its care. At adoption it becomes the first chapter of the pet's Digital Pet Passport, with each fact labelled by who entered it and what the shelter confirmed."
      status="Planned"
      sections={[
        {
          heading: "Intake summary",
          icon: ClipboardList,
          summary: "The basics a shelter records when a pet arrives.",
          items: [
            "Name, species, breed or mix, estimated age and sex",
            "Photos and microchip details where available",
            "Intake date and the shelter or rescue that cared for the pet",
            "Only the fields needed for the pet's care, nothing extra",
          ],
        },
        {
          heading: "Care notes",
          icon: HeartPulse,
          summary:
            "Practical history from the pet's time in care, so the first weeks at home start well.",
          items: [
            "Vaccination and treatment records the shelter chooses to share",
            "Food, routines and daily care habits",
            "Documents attached by the shelter, clearly marked as shelter-provided",
            "ShelterPawtners is not a veterinarian or medical authority",
          ],
        },
        {
          heading: "Behaviour notes",
          icon: PawPrint,
          summary:
            "What staff and volunteers learned about the pet's personality.",
          items: [
            "Likes, dislikes and known commands",
            "Notes on how the pet does with children, dogs and cats",
            "Observations labelled as shelter-entered, not as guarantees",
          ],
        },
        {
          heading: "Adoption confirmation",
          icon: BadgeCheck,
          summary:
            "An authorized shelter member records the adoption and starts a secure handover.",
          items: [
            "The Guardian signs in and claims the intended pet",
            "Guardianship and permissions change together, with an audit record",
            "Verified shelter adoption is what makes a pet ShelterCARD eligible",
            "A failed or expired claim leaves the record unchanged",
          ],
        },
        {
          heading: "What a Guardian controls",
          icon: KeyRound,
          summary:
            "After adoption the Guardian becomes the primary controller of the Passport.",
          items: [
            "Add new history, photos and care details over the pet's lifetime",
            "Choose which fields to share, and with whom",
            "Private fields stay private by default",
            "Shelter-confirmed facts stay labelled, so their source is always clear",
          ],
        },
        {
          heading: "What shelters can see",
          icon: Eye,
          summary:
            "Shelters keep an appropriate historical record, not open access to the Guardian's life.",
          items: [
            "The shelter's own records and the adoption it confirmed",
            "No ongoing access to the Guardian's private details",
            "Corrections keep an audit trail of who changed what",
          ],
        },
      ]}
      primary={{ label: "Create a free account", to: "/register" }}
      secondary={{ label: "See the Pet Passport", to: "/passport" }}
      related={[
        { label: "For shelters and rescues", to: "/shelters" },
        { label: "Learn about adoption rewards", to: "/learn" },
        { label: "Certified Shelter Pet Marketplace", to: "/marketplace" },
        { label: "Questions and answers", to: "/faq" },
      ]}
    />
  );
}
