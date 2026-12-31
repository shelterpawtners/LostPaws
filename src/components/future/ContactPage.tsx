import {
  Building2,
  Clock,
  HeartHandshake,
  Mail,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";
import { FutureOutline, type OutlineSection } from "./FutureOutline";

const sections: OutlineSection[] = [
  {
    heading: "General questions",
    icon: Mail,
    summary: "One address for anything that does not fit a specific team yet.",
    items: [
      "Email contact@shelterpawtners.com",
      "Questions about ShelterPawtners, your account or this site",
      "Feedback, ideas and accessibility issues",
    ],
  },
  {
    heading: "Adoption support",
    icon: HeartHandshake,
    summary:
      "For Guardians and shelters working through adoption verification.",
    items: [
      "Email adoptions@shelterpawtners.com",
      "Help linking a verified shelter adoption to your Digital Pet Passport",
      "Questions about ShelterCARD eligibility",
      "Shelter staff questions about the planned Digital Shelter Report Card",
    ],
  },
  {
    heading: "Pet businesses and partners",
    icon: Building2,
    summary:
      "For pet businesses interested in offering adoption-exclusive benefits.",
    items: [
      "Email petbiz@shelterpawtners.com",
      "Listing a business profile or offer in the Marketplace",
      "Updating offer terms, dates or availability",
      "Partnership enquiries are reviewed before anything is published",
    ],
  },
  {
    heading: "Planned contact form",
    icon: MessageSquareText,
    planned: true,
    summary:
      "A short form that routes your message to the right team. Not built yet.",
    items: [
      "Choose a topic: general, adoption support or pet business",
      "Ask only for what is needed to reply: name, email and message",
      "Keyboard and screen-reader friendly, with clear error messages",
      "A confirmation on screen after you send",
    ],
  },
  {
    heading: "Response goals",
    icon: Clock,
    summary:
      "These are goals we are working toward, not guaranteed response times.",
    items: [
      "Aim to acknowledge messages within two business days",
      "Adoption verification questions prioritised where a pet is waiting",
      "Status updates if a question needs more time",
    ],
  },
  {
    heading: "Privacy when you write to us",
    icon: ShieldCheck,
    summary: "We keep contact data to what is needed to help you.",
    items: [
      "Do not send passwords, card numbers or government IDs by email",
      "Pet medical records are not needed for general questions",
      "You can ask us to delete your data from the data deletion page",
    ],
  },
];

export function ContactPage() {
  return (
    <FutureOutline
      eyebrow="Contact"
      title="Reach the right ShelterPawtners team"
      lead="Contact cards for general questions, adoption support and pet businesses, plus a planned contact form that routes your message to the right people."
      status={null}
      sections={sections}
      primary={{ label: "Get support", to: "/support" }}
      secondary={{ label: "Read the FAQ", to: "/faq" }}
      related={[
        { label: "About ShelterPawtners", to: "/about" },
        { label: "For businesses", to: "/partners" },
        { label: "Learn", to: "/learn" },
        { label: "Data deletion", to: "/data-deletion" },
      ]}
    />
  );
}
