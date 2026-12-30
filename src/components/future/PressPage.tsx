import {
  FileText,
  Image,
  ListChecks,
  Mail,
  Megaphone,
  ShieldCheck,
} from "lucide-react";
import { FutureOutline } from "./FutureOutline";

/**
 * Outline for the planned press and media kit. Every fact listed here
 * describes the platform design only; no partner names, discount amounts,
 * statistics, donation totals or outcomes are claimed.
 */
export function PressPage() {
  return (
    <FutureOutline
      eyebrow="Press and media"
      title="Press and media kit"
      lead="A single place for journalists, shelters and partners to find accurate information about ShelterPawtners: approved brand assets, a short description, supportable facts and a direct media contact."
      status="Planned"
      primary={{ label: "Learn how it works", to: "/learn" }}
      secondary={{ label: "Contact support", to: "/support" }}
      sections={[
        {
          heading: "About ShelterPawtners",
          icon: Megaphone,
          summary:
            "A boilerplate description that press can quote without editing.",
          items: [
            "ShelterPawtners partners with businesses to reward shelter adoption and help end avoidable shelter euthanasia.",
            "Guardians who adopt from a shelter keep one Digital Pet Passport for their pet, with access to the core platform free.",
            "Verified shelter adoption is planned to unlock adoption-exclusive offers in a Certified Shelter Pet marketplace, subject to availability and terms.",
            "Short, medium and long versions of this description are planned.",
          ],
        },
        {
          heading: "Brand assets",
          icon: Image,
          summary: "Approved files for print and screen use.",
          items: [
            "Logo files in full colour, navy and white versions (planned)",
            "Brand colours with accessible contrast pairings",
            "Product screenshots taken from sample data only",
            "Usage guidance: clear space, minimum size and what to avoid",
          ],
        },
        {
          heading: "Fact sheet",
          icon: ListChecks,
          summary:
            "Only facts we can support today. Figures are added once they are verified.",
          items: [
            "What the platform does for Guardians, shelters and businesses",
            "Launch area: Michigan in 2027, expanding in 2028. Sign up now.",
            "Which features are live and which are planned",
            "Launch dates and verified figures, added only after they are confirmed",
          ],
        },
        {
          heading: "Claims we stand behind",
          icon: ShieldCheck,
          summary: "How we keep press coverage accurate.",
          items: [
            "No partner, discount or outcome is named until it is confirmed in writing",
            "Shelter and Guardian stories are shared only with their consent",
            "Pet health and personal details are never part of press materials",
            "Corrections are welcome through the media contact below",
          ],
        },
        {
          heading: "Press releases and coverage",
          icon: FileText,
          summary: "An archive of announcements as they happen.",
          items: [
            "Dated press releases with downloadable text",
            "Links to published coverage, with the outlet's permission",
            "Spokesperson bios and approved photos (planned)",
          ],
        },
        {
          heading: "Media contact",
          icon: Mail,
          summary:
            "For interviews, quotes, assets or fact checks, email contact@shelterpawtners.com.",
          items: [
            "Please include your outlet, deadline and the topic you are covering",
            "A dedicated press inbox and response time commitment are planned",
          ],
        },
      ]}
      related={[
        { label: "About ShelterPawtners", to: "/about" },
        { label: "Frequently asked questions", to: "/faq" },
        { label: "Partner with us", to: "/partners" },
        { label: "Shelters", to: "/shelters" },
      ]}
    />
  );
}
