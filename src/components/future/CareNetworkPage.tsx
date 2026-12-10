import {
  BadgeCheck,
  GraduationCap,
  HeartPulse,
  LockKeyhole,
  Scissors,
  ShieldCheck,
} from "lucide-react";
import { FutureOutline, type OutlineSection } from "./FutureOutline";

const sections: OutlineSection[] = [
  {
    heading: "Veterinary care",
    icon: HeartPulse,
    summary:
      "Local clinics could offer benefits to Guardians of verified shelter adoptees.",
    items: [
      "Clinics opt in and set their own offer, terms and dates",
      "Offers appear only to Guardians with a verified shelter adoption",
      "Typical areas: first wellness visit, vaccines, spay and neuter follow-up",
      "Offer value and eligibility shown before a Guardian books",
    ],
  },
  {
    heading: "Grooming and training",
    icon: Scissors,
    summary:
      "Groomers and trainers who help a newly adopted pet settle into home life.",
    items: [
      "Introductory grooming or behaviour sessions set by each provider",
      "Training support suited to pets adjusting after a shelter stay",
      "Provider profiles show services, location and offer terms",
      "Availability depends on providers in each area",
    ],
  },
  {
    heading: "Pet insurance",
    icon: ShieldCheck,
    summary:
      "Insurers could present adoption-exclusive options for lifelong care.",
    items: [
      "Plain-language plan summaries with the insurer's own terms",
      "Clear statement of what ShelterPawtners does and does not provide",
      "No quotes or premiums shown until a partner is confirmed",
      "Guardians choose whether to contact an insurer",
    ],
  },
  {
    heading: "Clinical history stays private",
    icon: LockKeyhole,
    summary:
      "Health records in the Digital Pet Passport belong to the Guardian's control.",
    items: [
      "Providers see clinical details only when the Guardian shares them",
      "Sharing is per provider and can be withdrawn",
      "Clinical history is never used for unrestricted marketing",
      "Each share is recorded so the Guardian can review who saw what",
    ],
  },
  {
    heading: "How providers join",
    icon: BadgeCheck,
    summary:
      "Care providers would join through the same business onboarding as other partners.",
    items: [
      "Business details and service area confirmed before listing",
      "Offers reviewed for clear value, eligibility and dates",
      "Providers can update or pause offers at any time",
    ],
  },
  {
    heading: "Learning for Guardians",
    icon: GraduationCap,
    summary: "Practical guides to help plan care after adoption.",
    items: [
      "What to ask at a first vet visit",
      "Choosing a groomer or trainer for a rescued pet",
      "Understanding pet insurance terms before you buy",
    ],
  },
];

/** Outline for the planned care provider network. Route: /care-network. */
export function CareNetworkPage() {
  return (
    <FutureOutline
      eyebrow="Care provider network"
      title="Care for life after adoption"
      lead="We plan to connect Guardians of shelter pets with vets, groomers, trainers and insurers who choose to offer adoption-exclusive benefits, while the pet's clinical history stays private and under the Guardian's control."
      status="Planned"
      sections={sections}
      primary={{ label: "Register your adopted pet", to: "/register" }}
      secondary={{
        label: "List your care business",
        to: "/register?type=petbiz",
      }}
      related={[
        { label: "Digital Pet Passport", to: "/passport" },
        { label: "Discounted Marketplace", to: "/marketplace" },
        { label: "Learn", to: "/learn" },
        { label: "Support", to: "/support" },
      ]}
    />
  );
}
