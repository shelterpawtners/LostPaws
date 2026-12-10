import { accountRegistrationPath } from "../domain";

/**
 * Value-first landing pages for the four signup audiences. The home page sends
 * visitors here before any form, so each page explains what that audience
 * gets, shows a labelled example, and only then asks them to register.
 *
 * Every statement must stay supportable (PRODUCT.md, CONTENT-STANDARDS.md):
 * examples are labelled as examples, sample businesses are labelled as
 * samples, and nothing claims savings totals, ratings or outcomes.
 */

export type PersonaTone = "pets" | "people" | "business" | "rave";
export type PersonaPlate = "guardian" | "shelter" | "petbiz" | "rave";
export type BenefitIcon =
  | "tag"
  | "passport"
  | "bowl"
  | "free"
  | "check"
  | "leash"
  | "store"
  | "heart"
  | "scan"
  | "music"
  | "users";

export type PersonaExample =
  | {
      kind: "savings";
      title: string;
      lead: string;
      monthlySpendCents: number;
      offerSharePercent: number;
      everydayPercent: number;
      certifiedPercent: number;
      note: string;
      link: { label: string; to: string };
    }
  | {
      kind: "timeline";
      title: string;
      lead: string;
      moments: { who: string; what: string }[];
      note: string;
    }
  | {
      kind: "offer";
      title: string;
      lead: string;
      business: string;
      service: string;
      everyday: string;
      certified: string;
      terms: string;
      note: string;
    };

export type PersonaLanding = {
  slug: string;
  tone: PersonaTone;
  plate: PersonaPlate;
  photo: { src: string; alt: string };
  /** Short audience name for tabs, chips and the closing link. */
  label: string;
  title: string;
  lead: string;
  primary: { label: string; to: string };
  secondary: { label: string; to: string };
  /** Home-page teaser shown in the audience switcher. */
  teaser: { headline: string; points: [string, string, string] };
  benefitsTitle: string;
  benefits: { icon: BenefitIcon; title: string; body: string }[];
  example: PersonaExample;
  stepsTitle: string;
  steps: { title: string; body: string }[];
  faq: { q: string; a: string }[];
  closing: { title: string; body: string };
  /** Required notice shown near the page's offers, if any. */
  notice?: string;
};

const michigan =
  "Sign up from anywhere in the United States. Our current focus is Metro Detroit and the state of Michigan.";

export const personaLandings: PersonaLanding[] = [
  {
    slug: "guardians",
    tone: "pets",
    plate: "guardian",
    photo: {
      src: "images/placeholder/guardian-hero.webp",
      alt: "A person on a sofa scratching their dog under the chin",
    },
    label: "Pet Guardians",
    title: "Your shelter adoption should keep paying off.",
    lead: "Participating businesses can give Certified Shelter Pets bigger offers on food, care and everyday services. Your free PawsPort, your pet’s Digital Pet Passport, keeps its record and shelter adoption in one place.",
    primary: {
      label: "Create my free Guardian account",
      to: accountRegistrationPath("guardian"),
    },
    secondary: { label: "Browse current offers", to: "/marketplace" },
    teaser: {
      headline:
        "Adopted from a shelter or rescue? Get bigger offers once it’s confirmed.",
      points: [
        "A free PawsPort for your pet’s record and shelter adoption",
        "Greater value from participating businesses once your shelter confirms",
        "Offers for food, care and everyday services, with terms shown up front",
      ],
    },
    benefitsTitle: "What you get as a Pet Guardian",
    benefits: [
      {
        icon: "tag",
        title: "Bigger offers for Certified Shelter Pets",
        body: "When your shelter or rescue confirms the adoption, your pet becomes a Certified Shelter Pet. Participating businesses can give certified pets greater value than their everyday offer.",
      },
      {
        icon: "passport",
        title: "One PawsPort for your pet",
        body: "Keep your pet’s identity, care details and shelter adoption together in one record that’s private by default.",
      },
      {
        icon: "bowl",
        title: "Offers for everyday care",
        body: "Food, grooming, training and local services from participating businesses. Each offer shows who qualifies, when it ends and its terms before you claim it.",
      },
      {
        icon: "free",
        title: "Free for Guardians",
        body: "Core features cost nothing, and you never need a payment card to sign up.",
      },
    ],
    example: {
      kind: "savings",
      title: "What a bigger offer can mean",
      lead: "A simple example with round numbers. You spend $100 a month on your pet and use offers on half of it.",
      monthlySpendCents: 10000,
      offerSharePercent: 50,
      everydayPercent: 10,
      certifiedPercent: 20,
      note: "Example only, not an estimate of what you will save. Real offers, discounts and terms are set by each participating business and vary.",
      link: {
        label: "Try it with your own numbers",
        to: "/learn/adoption-savings",
      },
    },
    stepsTitle: "How it works",
    steps: [
      {
        title: "Create your free account",
        body: "Your name, email and a password. Nothing else to start.",
      },
      {
        title: "Add your pet and ask for confirmation",
        body: "Start your pet’s PawsPort and give us your shelter or rescue’s contact details. We send them a private link to confirm the adoption.",
      },
      {
        title: "Use offers from participating businesses",
        body: "Claim an offer in the Marketplace and redeem it with the business, following its terms.",
      },
    ],
    faq: [
      {
        q: "Does it cost anything?",
        a: "No. Core features are free for Pet Guardians.",
      },
      {
        q: "My pet wasn’t adopted from a shelter. Can I still join?",
        a: "Yes. You can create a PawsPort and use offers that are open to all pets. Offers marked for Certified Shelter Pets need a confirmed shelter or rescue adoption.",
      },
      {
        q: "How does my shelter confirm the adoption?",
        a: "From your pet’s PawsPort, the primary Guardian gives us the shelter or rescue’s contact details, and we send them a private link to confirm the adoption. They don’t need an account. Once the confirmation is accepted (some need a quick review by our team), your pet becomes a Certified Shelter Pet.",
      },
      { q: "Where is it available?", a: michigan },
    ],
    closing: {
      title: "Start your pet’s PawsPort today.",
      body: "Free for Guardians. Add another role later with the same login.",
    },
  },
  {
    slug: "shelters-and-rescues",
    tone: "people",
    plate: "shelter",
    photo: {
      src: "images/placeholder/shelter-hero.webp",
      alt: "A person crouching beside a dog on a leash on an autumn woodland path",
    },
    label: "Shelters and rescues",
    title: "Help your adopters save long after they go home.",
    lead: "Confirm the adoptions you made. Each confirmed pet becomes a Certified Shelter Pet and can get greater value from participating businesses.",
    primary: {
      label: "Register my shelter or rescue",
      to: accountRegistrationPath("shelter"),
    },
    secondary: { label: "See what confirming does", to: "#persona-example" },
    teaser: {
      headline: "Help your adopters get more after adoption day.",
      points: [
        "Free for shelters and rescues",
        "Confirm adoptions from a private link; placement stays your process",
        "Confirmed pets can get bigger offers from participating businesses",
      ],
    },
    benefitsTitle: "What your organization gets",
    benefits: [
      {
        icon: "free",
        title: "Free for shelters and rescues",
        body: "There is no fee to register your organization or to confirm adoptions.",
      },
      {
        icon: "check",
        title: "Confirm adoptions, nothing more",
        body: "When an adopter asks, you get a private link to confirm the adoption. No login is needed. Applications and placement decisions stay in your existing process.",
      },
      {
        icon: "tag",
        title: "A reward for adopting from you",
        body: "Certified Shelter Pets can get greater value from participating businesses, so choosing a shelter or rescue pays off for adopters.",
      },
      {
        icon: "store",
        title: "Your listing in the Directory",
        body: "Claim or update your organization’s listing so adopters and businesses can find you.",
      },
    ],
    example: {
      kind: "timeline",
      title: "What happens when you confirm",
      lead: "One confirmation, and the adopter’s pet carries its shelter adoption with it.",
      moments: [
        {
          who: "Adopter",
          what: "Adds their pet and gives us your organization’s contact details.",
        },
        {
          who: "Your team",
          what: "Opens the private link, checks your records and confirms the adoption.",
        },
        {
          who: "ShelterPawtners",
          what: "Records your confirmation, after a quick review if we haven’t worked with your contact before, and marks the pet as a Certified Shelter Pet.",
        },
        {
          who: "Adopter",
          what: "Can claim Certified Shelter Pet offers from participating businesses.",
        },
      ],
      note: "Offers are set by each participating business and follow their terms.",
    },
    stepsTitle: "How to take part",
    steps: [
      {
        title: "Register your organization",
        body: "Create a free account and organization profile. We review new shelter registrations.",
      },
      {
        title: "Confirm adoption requests",
        body: "Requests from adopters arrive by email as a private link. Check your records and respond.",
      },
      {
        title: "Keep your listing current",
        body: "Claim or update your organization’s listing in the Directory so adopters can find you.",
      },
    ],
    faq: [
      {
        q: "Is it free?",
        a: "Yes. ShelterPawtners is free for shelters and rescues.",
      },
      {
        q: "Do we have to change how we place animals?",
        a: "No. Applications and placement decisions stay in your existing process. You only confirm adoptions you made.",
      },
      {
        q: "What does confirming an adoption mean?",
        a: "You check that the request matches an adoption in your records. A confirmed pet becomes a Certified Shelter Pet. You don’t need an account to respond.",
      },
      {
        q: "Where is it available?",
        a: "Shelters and rescues nationwide can register. Our current focus is Metro Detroit and the state of Michigan.",
      },
    ],
    closing: {
      title: "Make every adoption count for more.",
      body: "Register your organization. Add teammates later with the same login.",
    },
  },
  {
    slug: "pet-businesses",
    tone: "business",
    plate: "petbiz",
    photo: {
      src: "images/placeholder/petbiz-hero.webp",
      alt: "A groomer combing a small white dog on a grooming table",
    },
    label: "Pet businesses",
    title: "Meet new pet families right when they need you.",
    lead: "List your business and publish offers for Pet Guardians, with a bigger reward for Certified Shelter Pets. Listing and publishing offers are free.",
    primary: {
      label: "Register my pet business",
      to: accountRegistrationPath("petbiz"),
    },
    secondary: { label: "See a sample offer", to: "#persona-example" },
    teaser: {
      headline: "Reach adopters and show you support adoption.",
      points: [
        "A free business profile in the Directory and Marketplace",
        "Offers you control: what’s covered, who qualifies and when it ends",
        "A Certified Shelter Pet reward on every offer shows your support",
      ],
    },
    benefitsTitle: "What your business gets",
    benefits: [
      {
        icon: "store",
        title: "A free business profile",
        body: "Your logo, services and offers on one public page that Guardians can find in the Directory and Marketplace.",
      },
      {
        icon: "tag",
        title: "Offers you control",
        body: "Choose what each offer covers, who qualifies, when it ends and any limits. Every new offer includes a Certified Shelter Pet reward.",
      },
      {
        icon: "heart",
        title: "Show you support adoption",
        body: "Guardians can see that your business rewards shelter and rescue adoption.",
      },
      {
        icon: "scan",
        title: "Simple redemption",
        body: "Guardians show a redemption code at your business. You check it and mark it used.",
      },
    ],
    example: {
      kind: "offer",
      title: "A sample offer",
      lead: "Every new offer includes a Certified Shelter Pet reward. This sample gives everyone an everyday reward and Certified Shelter Pets a bigger one.",
      business: "Sample Grooming Co.",
      service: "First full groom",
      everyday: "10% off for all pets",
      certified: "25% off for Certified Shelter Pets",
      terms: "One per pet. Ends on the date you choose.",
      note: "Sample for illustration. You set your own offer, reward and terms.",
    },
    stepsTitle: "How to get started",
    steps: [
      {
        title: "Register your business",
        body: "Create a free account for your business.",
      },
      {
        title: "Add your company name and logo",
        body: "Build the profile Guardians will see.",
      },
      {
        title: "Publish your first offer",
        body: "Set the everyday reward, the bigger Certified Shelter Pet reward, dates and terms.",
      },
    ],
    faq: [
      {
        q: "What does it cost?",
        a: "Listing your business and publishing offers are free. Register before January 1, 2027 and your founding account is intended to stay free of subscription fees. Final terms are still being confirmed.",
      },
      {
        q: "Who pays for the discount?",
        a: "Your business funds its own offers. ShelterPawtners does not process payments today.",
      },
      {
        q: "Why a bigger reward for Certified Shelter Pets?",
        a: "Rewarding shelter adoption is the purpose of ShelterPawtners. Every new offer must include a Certified Shelter Pet reward. You can give everyone an everyday reward and Certified Shelter Pets a bigger one, or make a free-item or buy-one offer for Certified Shelter Pets only or double it for them.",
      },
      {
        q: "Where is it available?",
        a: "Businesses nationwide can join. Our current focus is Metro Detroit and the state of Michigan.",
      },
    ],
    closing: {
      title: "Put your business in front of new pet families.",
      body: "Register free, add your logo and publish your first offer.",
    },
    notice:
      "Offers come from participating businesses and follow each offer’s terms.",
  },
  {
    slug: "human-businesses",
    tone: "rave",
    plate: "rave",
    photo: {
      src: "images/placeholder/rave-hero.webp",
      alt: "A crowd gathered under string lights at an outdoor evening event",
    },
    label: "RAVE Shelter vendors",
    title: "Bring your booth into the adoption mission.",
    lead: "RAVE Shelter — Rewarding Adoption with Vendor Exclusives. Event vendors and businesses serving the RAVE community publish offers, with a bigger reward for Guardians of Certified Shelter Pets.",
    primary: {
      label: "Register as a vendor",
      to: accountRegistrationPath("rave_vendor"),
    },
    secondary: { label: "See the RAVE Shelter mission", to: "/rave" },
    teaser: {
      headline: "Vendor exclusives that reward shelter adoption.",
      points: [
        "A free vendor profile and offers for the RAVE community",
        "A bigger reward for Guardians of Certified Shelter Pets",
        "Businesses serving pets or people are welcome",
      ],
    },
    benefitsTitle: "What vendors get",
    benefits: [
      {
        icon: "store",
        title: "A free vendor profile",
        body: "Show your brand, products and services to the RAVE Shelter community.",
      },
      {
        icon: "music",
        title: "Exclusives for the community",
        body: "Publish vendor exclusives for ravers and shelter supporters, with dates and terms shown up front.",
      },
      {
        icon: "tag",
        title: "More for shelter adopters",
        body: "Every new offer includes a reward for Guardians of Certified Shelter Pets, either bigger than the everyday reward or just for them.",
      },
      {
        icon: "users",
        title: "People and pet businesses",
        body: "You don’t need to sell pet products. Businesses serving people can take part with their own offers.",
      },
    ],
    example: {
      kind: "offer",
      title: "A sample vendor exclusive",
      lead: "An everyday reward for everyone, and a bigger one for Guardians of Certified Shelter Pets.",
      business: "Sample Festival Wear",
      service: "Any order",
      everyday: "10% off for everyone",
      certified: "20% off for Guardians of Certified Shelter Pets",
      terms: "Limited to the dates you set.",
      note: "Sample for illustration. You set your own offer, reward and terms.",
    },
    stepsTitle: "How to get started",
    steps: [
      {
        title: "Create a vendor account",
        body: "Register free as a RAVE Shelter vendor.",
      },
      {
        title: "Add your brand",
        body: "Your company name, logo and what you offer.",
      },
      {
        title: "Publish a vendor exclusive",
        body: "Set the everyday reward, the bigger Certified Shelter Pet reward, dates and terms.",
      },
    ],
    faq: [
      {
        q: "Is RAVE Shelter part of a festival?",
        a: "No. RAVE Shelter is an independent community initiative. No festival affiliation or endorsement is implied.",
      },
      {
        q: "What does it cost?",
        a: "Creating a vendor profile and publishing offers are free.",
      },
      {
        q: "Do I need to sell pet products?",
        a: "No. Businesses serving people can join too, and give adopters a bonus on their own products or services.",
      },
      { q: "Where is it available?", a: michigan },
    ],
    closing: {
      title: "Make your next exclusive count for shelter pets.",
      body: "Register free and publish your first vendor exclusive.",
    },
    notice:
      "Independent community initiative. No festival affiliation or endorsement is implied. Offers are subject to each participating provider’s terms and availability.",
  },
];

/** The landing page that explains each signup account type. */
export const landingSlugForAccount = {
  guardian: "guardians",
  shelter: "shelters-and-rescues",
  petbiz: "pet-businesses",
  rave_vendor: "human-businesses",
} as const;

export function findPersonaLanding(slug: string) {
  return personaLandings.find((landing) => landing.slug === slug);
}

/** Integer cents in; integer cents out. */
export function savingsExample(
  example: Extract<PersonaExample, { kind: "savings" }>,
) {
  const usedCents = Math.round(
    (example.monthlySpendCents * example.offerSharePercent) / 100,
  );
  const everydayCents = Math.round((usedCents * example.everydayPercent) / 100);
  const certifiedCents = Math.round(
    (usedCents * example.certifiedPercent) / 100,
  );
  return {
    usedCents,
    everydayCents,
    certifiedCents,
    everydayYearCents: everydayCents * 12,
    certifiedYearCents: certifiedCents * 12,
  };
}
