import {
  BadgeCheck,
  Building2,
  HandHeart,
  Heart,
  IdCard,
  Store,
} from "lucide-react";
import {
  AudienceSwitcher,
  HowItWorksLoop,
  WhoPaysWhat,
  WhyWeExist,
} from "../home/MovedSections";
import { Section } from "../../design/ui";
import { MotionLoop, type LoopName } from "../sheltercard-motion";
import { FutureOutline, type OutlineSection } from "./FutureOutline";

/** The ShelterCARD loops as step pictures (issue 610 motion set). */
const loops: { name: LoopName; title: string; body: string }[] = [
  {
    name: "why",
    title: "Adopt",
    body: "A shelter or rescue confirms your adoption.",
  },
  {
    name: "reveal",
    title: "Get the card",
    body: "Your pet’s ShelterCARD is ready, free.",
  },
  {
    name: "booklet",
    title: "Show it",
    body: "Pick an offer and show the card at the business.",
  },
  {
    name: "punch",
    title: "Get a punch",
    body: "Each redeemed offer adds a punch to the card.",
  },
];

const sections: OutlineSection[] = [
  {
    heading: "1. Adopt from a shelter",
    icon: Heart,
    summary:
      "Every journey starts with a shelter adoption. Adoption is what makes a pet a Certified Shelter Pet.",
    items: [
      "Guardian adopts a pet from a participating shelter or rescue",
      "Shelter records the adoption in its normal process",
      "One pet identity is created and shared across the platform",
    ],
  },
  {
    heading: "2. Confirm the adoption",
    icon: BadgeCheck,
    summary:
      "The shelter confirms the adoption so eligibility comes from a verified record, not a self-claim.",
    items: [
      "Shelter confirms the Guardian and pet through a secure link",
      "Confirmation is recorded with its source and date",
      "Guardian sees a clear confirmed or pending status",
    ],
  },
  {
    heading: "3. ShelterCARD and the pet profile",
    icon: IdCard,
    summary:
      "One pet profile per pet keeps key details in one place, controlled by the Guardian.",
    items: [
      "Pet profile and adoption record in one view",
      "Shelter Report Card alongside them (planned)",
      "Guardian decides who can see what",
      "Clinical history stays private and out of marketing",
    ],
  },
  {
    heading: "4. ShelterCARD and offers",
    icon: Store,
    summary:
      "A confirmed adoption makes the Guardian eligible for ShelterCARD and adoption-exclusive offers, subject to availability and terms.",
    items: [
      "Guardians browse offers from pet business partners in the Marketplace",
      "Each offer shows its value, eligibility, dates and terms",
      "Redemption is tracked so partners and Guardians see the same record",
    ],
  },
  {
    heading: "5. Giving back to shelters",
    icon: HandHeart,
    planned: true,
    summary:
      "Planned: a way for partner activity to support the shelters that made the adoption possible.",
    items: [
      "Giving options are planned and not live yet",
      "Any amounts shown will come from recorded activity only",
      "Shelters will see how support connects to their adoptions",
    ],
  },
  {
    heading: "Three lanes, one platform",
    icon: Building2,
    summary: "Each role has its own path and only sees what it needs.",
    items: [
      "Guardians: adopt, confirm, keep a pet profile and use eligible offers. Core access is free",
      "Shelters: confirm adoptions. Sharing Report Card details and following outcomes are planned",
      "Pet business partners: publish adoption-exclusive offers and track redemptions",
    ],
  },
];

export function HowItWorksPage() {
  return (
    <>
      <FutureOutline
        eyebrow="How it works"
        title="From adoption to lifelong rewards"
        lead="ShelterPawtners connects Guardians, shelters and pet business partners around one verified adoption, so adopting a shelter pet can come with real, clearly stated benefits."
        status={null}
        sections={sections}
        primary={{ label: "Create a free account", to: "/register" }}
        secondary={{ label: "Browse the Marketplace", to: "/marketplace" }}
        related={[
          { label: "Learn", to: "/learn" },
          { label: "For shelters", to: "/shelters" },
          { label: "For businesses", to: "/partners" },
          { label: "FAQ", to: "/faq" },
          { label: "Support", to: "/support" },
        ]}
      />
      <Section aria-labelledby="how-motion-title">
        <h2 id="how-motion-title">The ShelterCARD in four steps</h2>
        <p className="scmLoopGridNote">
          Offers come from participating businesses, subject to availability and
          each offer’s terms.
        </p>
        <ol className="scmLoopGrid">
          {loops.map((loop, i) => (
            <li key={loop.name}>
              <MotionLoop
                name={loop.name}
                caption={
                  <>
                    <strong>
                      {i + 1}. {loop.title}
                    </strong>
                    {loop.body}
                  </>
                }
              />
            </li>
          ))}
        </ol>
      </Section>
      {/* Moved from the home page in R5.6 (issue 558), unchanged. */}
      <div className="spHome">
        <HowItWorksLoop />
        <WhoPaysWhat />
        <WhyWeExist />
        <AudienceSwitcher />
      </div>
    </>
  );
}
