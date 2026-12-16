import { accountRegistrationPath } from "../domain";

export const participationPages = [
  {
    slug: "guardians",
    audience: "Guardians",
    heading: "Give your pet’s history a home",
    summary:
      "Keep useful records in a private Digital Pet Passport and find offers for everyday care.",
    steps: [
      "Start a Passport and keep notes you can refer to as your pet’s needs change.",
      "Ask your shelter to confirm an adoption. Some offers require verified shelter adoption, and eligibility depends on the offer.",
    ],
    action: {
      label: "Create a Guardian account",
      to: accountRegistrationPath("guardian"),
    },
  },
  {
    slug: "shelters-and-rescues",
    audience: "Shelters and rescues",
    heading: "Keep useful information with the pet",
    summary:
      "Help Guardians start with what your team already knows about a pet and respond to requests to confirm adoption.",
    steps: [
      "Use ShelterPawtners to support the handoff after placement.",
      "Keep adoption applications and placement decisions in your existing process.",
    ],
    action: {
      label: "Register a shelter or rescue",
      to: accountRegistrationPath("shelter"),
    },
  },
  {
    slug: "veterinary-practices",
    audience: "Veterinary practices",
    heading: "Help Guardians prepare for care visits",
    summary:
      "Encourage families to bring current information and questions to each visit.",
    steps: [
      "Guardians can keep their own notes in the Digital Pet Passport and choose what to share with you.",
      "Continue using your practice’s approved channels and systems for clinical records.",
    ],
    action: { label: "Read about the Passport", to: "/passport" },
  },
  {
    slug: "pet-businesses",
    audience: "Pet businesses",
    heading: "Make your services easier for Guardians to find",
    summary:
      "List practical products or services for pets and publish offers that fit your business.",
    steps: [
      "Choose the products or services your offer covers, who qualifies and when the offer ends.",
      "Help prospective customers understand the terms before they claim an offer.",
    ],
    action: {
      label: "Register a pet business",
      to: accountRegistrationPath("petbiz"),
    },
  },
  {
    slug: "human-businesses",
    audience: "Human businesses",
    heading: "Bring everyday businesses into the adoption mission",
    summary:
      "RAVE Shelter gives event Pawtners and other businesses serving its audience a way to offer products and services.",
    steps: [
      "Create a Pawtner account if the RAVE Shelter audience fits your business.",
      "For other participation ideas, start with the support team.",
    ],
    action: {
      label: "Register as a RAVE Shelter Pawtner",
      to: accountRegistrationPath("rave_vendor"),
    },
  },
  {
    slug: "retailers-and-sponsors",
    audience: "National retailers and corporate sponsors",
    heading: "Explore ways to support adoption at scale",
    summary:
      "Support animal welfare in communities where your teams and customers already live.",
    steps: [
      "Talk with local organizations about their priorities before planning an initiative.",
      "Discuss offer participation or ways to encourage direct shelter support with ShelterPawtners.",
    ],
    action: { label: "Start a conversation", to: "/support?topic=sponsor" },
  },
  {
    slug: "technology-providers",
    audience: "Technology providers",
    heading: "Explore how care information can travel safely",
    summary:
      "Help reduce repeat work for organizations using established tools.",
    steps: [
      "Start with a concrete workflow, such as carrying an adoption record forward with permission.",
      "Discuss authorized interfaces and who controls the information before any integration work begins.",
    ],
    action: { label: "Start a conversation", to: "/support?topic=integration" },
  },
  {
    slug: "animal-welfare-networks",
    audience: "Animal welfare networks",
    heading: "Connect local organizations with useful resources",
    summary:
      "Share information that helps shelters and rescues support families after adoption.",
    steps: [
      "Point your members to resources that suit their own workflows.",
      "Tell us where existing processes create extra work for shelter staff or Guardians.",
    ],
    action: { label: "Start a conversation", to: "/support?topic=network" },
  },
  {
    slug: "volunteers-and-community",
    audience: "Volunteers and community",
    heading: "Support the shelters you care about",
    summary:
      "Help connect prospective adopters with local organizations and reliable information.",
    steps: [
      "Ask a shelter or rescue directly about its current fostering, volunteering or supply needs.",
      "Share practical guidance on adoption and caring for pets.",
    ],
    action: { label: "Find local events", to: "/events" },
  },
];

export function findParticipationPage(slug: string) {
  return participationPages.find((page) => page.slug === slug);
}
