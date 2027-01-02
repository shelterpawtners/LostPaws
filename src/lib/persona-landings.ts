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

export type PersonaTone =
  | "pets"
  | "people"
  | "business"
  | "rave"
  | "care"
  | "sponsor"
  | "tech"
  | "network"
  | "community";
export type PersonaPlate = "guardian" | "shelter" | "petbiz" | "rave";

/**
 * "signup" audiences have an account type and a registration CTA. "resource"
 * audiences have no signup type yet, so their CTA goes to support or a
 * resource page and every capability beyond that is worded as planned.
 */
export type PersonaKind = "signup" | "resource";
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
  kind: PersonaKind;
  tone: PersonaTone;
  plate: PersonaPlate;
  /** Hero photo. Omitted where a photo would not fit the audience, and the
   *  line-art plate stands alone. */
  photo?: { src: string; alt: string };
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
  "Sign up from anywhere in the United States. Michigan in 2027, expanding in 2028. Sign up now.";

const signupLandings: PersonaLanding[] = [
  {
    slug: "guardians",
    kind: "signup",
    tone: "pets",
    plate: "guardian",
    photo: {
      src: "images/placeholder/guardian-hero.webp",
      alt: "A person on a sofa scratching their dog under the chin",
    },
    label: "Pet Guardians",
    title: "Your ShelterCARD: card, pet profile and offers in one.",
    lead: "Once your shelter or rescue confirms the adoption, your pet earns the Certified Adopted Shelter Pet Seal (CASPS). It unlocks ShelterCARD-exclusive offers from local business Pawtners on food, care and everyday services, for your pet’s whole life, on each offer’s terms. Already have a shelter pet? You can start today.",
    primary: {
      label: "Create my free Guardian account",
      to: accountRegistrationPath("guardian"),
    },
    secondary: { label: "Browse current offers", to: "/marketplace" },
    teaser: {
      headline:
        "Adopted from a shelter or rescue? Get bigger offers once it’s confirmed.",
      points: [
        "A free pet profile for your pet’s record and shelter adoption",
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
        title: "One pet profile for your pet",
        body: "Keep your pet’s identity, care details and shelter adoption together in one record. Health records and contact details stay private.",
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
    stepsTitle: "How it works, step by step",
    steps: [
      {
        title: "Create your free account",
        body: "Your name, email and a password. Nothing else to start, whether you adopted last week or years ago.",
      },
      {
        title: "Add your pet and ask for confirmation",
        body: "Start your pet’s profile and give us your shelter or rescue’s contact details. We send them a private link to confirm the adoption.",
      },
      {
        title: "Get the Certified Adopted Shelter Pet Seal",
        body: "Once the shelter confirms, the Seal is added to your pet’s profile and stays with them for life.",
      },
      {
        title: "Use offers from business Pawtners",
        body: "Claim an offer in the Marketplace and redeem it with the business, following its terms. Each claim is stamped into the pet profile.",
      },
    ],
    faq: [
      {
        q: "Does it cost anything?",
        a: "No. Core features are free for Pet Guardians.",
      },
      {
        q: "My pet wasn’t adopted from a shelter. Can I still join?",
        a: "Yes. You can create a pet profile and use offers that are open to all pets. Offers marked for Certified Shelter Pets need a confirmed shelter or rescue adoption.",
      },
      {
        q: "How does my shelter confirm the adoption?",
        a: "From your pet’s profile, the primary Guardian gives us the shelter or rescue’s contact details, and we send them a private link to confirm the adoption. They don’t need an account. Once the confirmation is accepted (some need a quick review by our team), your pet becomes a Certified Shelter Pet.",
      },
      { q: "Where is it available?", a: michigan },
    ],
    closing: {
      title: "Adoption now has rewards. Start your ShelterCARD today.",
      body: "Free for Guardians. Add another role later with the same login.",
    },
  },
  {
    slug: "shelters-and-rescues",
    kind: "signup",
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
        a: "Shelters and rescues nationwide can register. Michigan in 2027, expanding in 2028. Sign up now.",
      },
    ],
    closing: {
      title: "Make every adoption count for more.",
      body: "Register your organization. Add teammates later with the same login.",
    },
  },
  {
    slug: "pet-businesses",
    kind: "signup",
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
        a: "Listing your business and publishing offers are free. Register by December 31, 2027 and your founding account is intended to stay free of subscription fees. Founding businesses that register early are also intended to get one set of extras to use after launch: before March 1, 2027, two spotlights and one sponsor placement; before July 1, 2027, two spotlights; before October 1, 2027, one spotlight. Final terms are still being confirmed.",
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
        a: "Businesses nationwide can join. Michigan in 2027, expanding in 2028. Sign up now.",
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
    kind: "signup",
    tone: "rave",
    plate: "rave",
    photo: {
      src: "images/placeholder/rave-hero.webp",
      alt: "A crowd gathered under string lights at an outdoor evening event",
    },
    label: "RAVE Shelter Pawtners",
    title: "Bring your booth into the adoption mission.",
    lead: "RAVE Shelter — Rewarding Adoption with Vendor Exclusives. Event Pawtners and businesses serving the RAVE community publish offers, with a bigger reward for Guardians of Certified Shelter Pets.",
    primary: {
      label: "Register as a Pawtner",
      to: accountRegistrationPath("rave_vendor"),
    },
    secondary: { label: "See the RAVE Shelter mission", to: "/rave" },
    teaser: {
      headline: "Pawtner exclusives that reward shelter adoption.",
      points: [
        "A free Pawtner profile and offers for the RAVE community",
        "A bigger reward for Guardians of Certified Shelter Pets",
        "Businesses serving pets or people are welcome",
      ],
    },
    benefitsTitle: "What Pawtners get",
    benefits: [
      {
        icon: "store",
        title: "A free Pawtner profile",
        body: "Show your brand, products and services to the RAVE Shelter community.",
      },
      {
        icon: "music",
        title: "Exclusives for the community",
        body: "Publish Pawtner exclusives for ravers and shelter supporters, with dates and terms shown up front.",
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
      title: "A sample Pawtner exclusive",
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
        title: "Create a Pawtner account",
        body: "Register free as a RAVE Shelter Pawtner.",
      },
      {
        title: "Add your brand",
        body: "Your company name, logo and what you offer.",
      },
      {
        title: "Publish a Pawtner exclusive",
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
        a: "Creating a Pawtner profile and publishing offers are free.",
      },
      {
        q: "Do I need to sell pet products?",
        a: "No. Businesses serving people can join too, and give adopters a bonus on their own products or services.",
      },
      { q: "Where is it available?", a: michigan },
    ],
    closing: {
      title: "Make your next exclusive count for shelter pets.",
      body: "Register free and publish your first Pawtner exclusive.",
    },
    notice:
      "Independent community initiative. No festival affiliation or endorsement is implied. Offers are subject to each participating provider’s terms and availability.",
  },
];

/**
 * Resource audiences start a conversation on the support page with their topic
 * preselected, so the landing's ask carries over (see SupportPage topics).
 */
const conversationCta = (topic: string) => ({
  label: "Start a conversation",
  to: `/support?topic=${topic}`,
});
const noSignup =
  "There is no account type for this audience yet. Nothing on this page is a commitment until we agree it with you.";

/**
 * Landing pages for audiences with no signup account type. Only capabilities
 * that exist today are stated as available. Anything else is worded as
 * planned. These pages make no savings, partnership, discount, donation or
 * outcome claims and name no real organizations.
 */
const resourceLandings: PersonaLanding[] = [
  {
    slug: "veterinary-practices",
    kind: "resource",
    tone: "care",
    plate: "guardian",
    photo: {
      src: "images/placeholder/petbiz-hero.webp",
      alt: "A person combing a small white dog standing on a table",
    },
    label: "Veterinary practices",
    title: "Help Guardians arrive at each visit prepared.",
    lead: "Guardians can keep their own notes and questions about a pet in its pet profile. Your practice keeps using its own approved systems for clinical records.",
    primary: conversationCta("care"),
    secondary: { label: "Read about the ShelterCARD profile", to: "/passport" },
    teaser: {
      headline: "Families can bring their own notes to each visit.",
      points: [
        "Guardians keep their own pet notes in a pet profile",
        "Clinical records stay in your own systems",
        "Guardian-controlled sharing is planned, not live",
      ],
    },
    benefitsTitle: "What a practice can expect",
    benefits: [
      {
        icon: "passport",
        title: "Guardians bring their own notes",
        body: "Families can keep care details and questions about their pet in a pet profile that they control, and refer to them at a visit.",
      },
      {
        icon: "check",
        title: "Your records stay in your systems",
        body: "ShelterPawtners is not a veterinarian and does not replace practice software. Clinical records stay with your practice.",
      },
      {
        icon: "heart",
        title: "Adoption context stays with the pet",
        body: "When a shelter or rescue confirms an adoption, that confirmation is attached to the pet’s identity instead of living in a separate folder.",
      },
      {
        icon: "leash",
        title: "Planned: sharing you can rely on",
        body: "Letting a Guardian choose to share selected pet profile details with a practice is planned. It is not available today.",
      },
    ],
    example: {
      kind: "timeline",
      title: "How a visit could go",
      lead: "A walk through one possible visit, with each party in control of its own information.",
      moments: [
        {
          who: "Guardian",
          what: "Keeps notes and questions in the pet profile between visits.",
        },
        {
          who: "Practice",
          what: "Runs the visit and records care in its own approved systems.",
        },
        {
          who: "Guardian",
          what: "Asks questions with their own notes in hand.",
        },
        {
          who: "Planned",
          what: "With the Guardian’s choice, selected details could be shared with the practice. Not available today.",
        },
      ],
      note: "Example only. It describes a possible visit, not a feature available today.",
    },
    stepsTitle: "How to take part today",
    steps: [
      {
        title: "Read about the ShelterCARD profile",
        body: "See what Guardians can keep. Health records and contact details stay private.",
      },
      {
        title: "Tell us what would help",
        body: "Contact support with the visit questions or records your team would find most useful.",
      },
      {
        title: "Keep your current systems",
        body: "Nothing changes in how your practice stores or exchanges clinical records.",
      },
    ],
    faq: [
      {
        q: "Is there a veterinary account?",
        a: "Not yet. There is no signup type for practices. Contact support to tell us what would be useful.",
      },
      {
        q: "Does this replace our practice software?",
        a: "No. Clinical records stay in your own systems.",
      },
      {
        q: "Will clinical history be used for marketing?",
        a: "No. ShelterPawtners keeps clinical history out of unrestricted marketing.",
      },
      {
        q: "What does it cost to get in touch?",
        a: "Contacting us is free. Core Guardian features are free for Guardians.",
      },
    ],
    closing: {
      title: "Tell us what your practice needs from a pet profile.",
      body: "Start with a conversation. We will say plainly what exists today and what is planned.",
    },
    notice: noSignup,
  },
  {
    slug: "retailers-and-sponsors",
    kind: "resource",
    tone: "sponsor",
    plate: "petbiz",
    photo: {
      src: "images/placeholder/rave-hero.webp",
      alt: "A dog being stroked by a person at a crowded outdoor event",
    },
    label: "Retailers and sponsors",
    title: "Explore supporting adoption in the communities you serve.",
    lead: "National retailers and corporate sponsors can talk with us about offers for adopters and about encouraging direct support for shelters. There is no sponsor account yet, so the first step is a conversation.",
    primary: conversationCta("sponsor"),
    secondary: { label: "Browse current offers", to: "/marketplace" },
    teaser: {
      headline: "Start a conversation about supporting adoption at scale.",
      points: [
        "Offers for adopters are how pet businesses take part today",
        "Direct shelter support is encouraged, not collected by us",
        "No sponsor packages or pricing are published",
      ],
    },
    benefitsTitle: "What a first conversation covers",
    benefits: [
      {
        icon: "tag",
        title: "Offers for adopters",
        body: "Pet businesses can already publish offers on the Marketplace. We can discuss whether a larger organization’s offers fit the same model.",
      },
      {
        icon: "heart",
        title: "Direct shelter support",
        body: "ShelterPawtners accepts no direct charitable donations. We can discuss ways for your teams and customers to support shelters directly.",
      },
      {
        icon: "check",
        title: "Clear terms",
        body: "Every offer on the Marketplace shows who qualifies, its dates and its terms. Any sponsor activity would follow the same rule.",
      },
      {
        icon: "store",
        title: "Local first",
        body: "Michigan in 2027, expanding in 2028. Sign up now. The platform is built to work nationwide.",
      },
    ],
    example: {
      kind: "timeline",
      title: "How a first conversation could go",
      lead: "Three steps, none of which commits either side.",
      moments: [
        {
          who: "Your team",
          what: "Tells us which communities you serve and what you would like to support.",
        },
        {
          who: "ShelterPawtners",
          what: "Explains what is live today and what is planned, in plain terms.",
        },
        {
          who: "Together",
          what: "Decide whether anything is worth testing, and put any agreement in writing.",
        },
      ],
      note: "Example only. It describes a possible conversation, not an existing program.",
    },
    stepsTitle: "How to start",
    steps: [
      {
        title: "Look at what is live",
        body: "Browse the Marketplace to see how offers, eligibility and terms appear to Guardians.",
      },
      {
        title: "Contact support",
        body: "Tell us about your organization and the communities you serve.",
      },
      {
        title: "Agree anything in writing",
        body: "Nothing is offered or promised until we have agreed it with you.",
      },
    ],
    faq: [
      {
        q: "Are there sponsor packages or prices?",
        a: "No packages or pricing are published. Nothing is offered until we agree it with you in writing.",
      },
      {
        q: "Does ShelterPawtners list retail or sponsor partners?",
        a: "This page does not describe any existing retail or sponsor partnership.",
      },
      {
        q: "Can we donate through ShelterPawtners?",
        a: "No. ShelterPawtners accepts no direct charitable donations today. We encourage giving directly to shelters.",
      },
      { q: "Where is it available?", a: michigan },
    ],
    closing: {
      title: "Start the conversation.",
      body: "Tell us where your teams and customers live and what you would like to support.",
    },
    notice: noSignup,
  },
  {
    slug: "technology-providers",
    kind: "resource",
    tone: "tech",
    plate: "shelter",
    label: "Technology providers",
    title: "Carry care information forward, with permission.",
    lead: "Organizations already use established tools. We want to reduce repeat work by carrying an adoption record forward only where the people involved have authorized it. There is no public API today, so we begin with one workflow.",
    primary: conversationCta("integration"),
    secondary: { label: "How records stay permissioned", to: "#pl-benefits" },
    teaser: {
      headline: "Start with one workflow, not an integration project.",
      points: [
        "One pet identity, with human identity kept separate",
        "Authorized interfaces and scoped access only",
        "No public API or integration program today",
      ],
    },
    benefitsTitle: "How we approach integrations",
    benefits: [
      {
        icon: "passport",
        title: "One identity per pet",
        body: "ShelterPawtners keeps a single pet identity and keeps human identity, guardianship and access separate from pet data.",
      },
      {
        icon: "check",
        title: "Authorized interfaces",
        body: "We prefer authorized interfaces to systems an organization already uses, and the organization decides what moves.",
      },
      {
        icon: "scan",
        title: "Provenance kept",
        body: "Source identifiers and the origin of each record are retained, so conflicts can be reviewed rather than silently overwritten.",
      },
      {
        icon: "users",
        title: "Planned: integration conversations",
        body: "Any integration program is planned. Today the way in is a concrete workflow discussed with our team.",
      },
    ],
    example: {
      kind: "timeline",
      title: "A workflow worth discussing",
      lead: "One narrow handoff, described step by step.",
      moments: [
        {
          who: "Shelter system",
          what: "Records that an adoption took place, in the shelter’s own tool.",
        },
        {
          who: "With permission",
          what: "The adoption record is carried to the pet’s identity through an authorized interface.",
        },
        {
          who: "Guardian",
          what: "Sees the confirmed adoption in the pet profile without re-entering it.",
        },
      ],
      note: "Example only. No integration or public API is available today.",
    },
    stepsTitle: "How to start",
    steps: [
      {
        title: "Name one workflow",
        body: "For example, carrying an adoption record forward. Keep it narrow.",
      },
      {
        title: "Say who controls the data",
        body: "We discuss who owns the information and who must authorize its use.",
      },
      {
        title: "Decide together",
        body: "No integration work starts until the owners of the information have agreed to it.",
      },
    ],
    faq: [
      {
        q: "Is there a public API?",
        a: "Not today. Contact support to describe the workflow you have in mind.",
      },
      {
        q: "Do you want access to our customers’ data?",
        a: "No. Information moves only where the organization that controls it has authorized it.",
      },
      {
        q: "What does a conversation cost?",
        a: "Nothing. We publish no integration pricing and make no commitment until we agree one with you.",
      },
    ],
    closing: {
      title: "Bring us one workflow.",
      body: "We will tell you plainly whether it fits, what exists today and what does not.",
    },
    notice: noSignup,
  },
  {
    slug: "animal-welfare-networks",
    kind: "resource",
    tone: "network",
    plate: "shelter",
    photo: {
      src: "images/placeholder/shelter-hero.webp",
      alt: "A person crouching beside a leashed dog on a leaf-covered woodland path",
    },
    label: "Animal welfare networks",
    title: "Help member organizations support families after adoption.",
    lead: "Coalitions, associations and regional networks can point members to resources that suit their own workflows, and tell us where today’s processes create extra work. There is no network account yet.",
    primary: conversationCta("network"),
    secondary: { label: "See the Michigan directory", to: "/shelters" },
    teaser: {
      headline: "Point members to tools that fit how they already work.",
      points: [
        "A public directory of Michigan shelters and rescues",
        "Shelters confirm adoptions in their own words and time",
        "Tell us where members face repeat work",
      ],
    },
    benefitsTitle: "What a network can use today",
    benefits: [
      {
        icon: "users",
        title: "A public directory",
        body: "Michigan shelters and rescues are listed from public sources, and an organization can claim its listing at any time.",
      },
      {
        icon: "check",
        title: "Adoption confirmed by the shelter",
        body: "A shelter or rescue confirms an adoption in its own process, and that confirmation attaches to the pet’s identity.",
      },
      {
        icon: "heart",
        title: "Resources for after adoption",
        body: "Members can point families to adoption and pet care guidance, without changing how they screen or place pets.",
      },
      {
        icon: "store",
        title: "Planned: network-level tools",
        body: "Anything designed for networks, as opposed to individual shelters, is planned. We would shape it with your input.",
      },
    ],
    example: {
      kind: "timeline",
      title: "How a network could use it",
      lead: "A possible path from a member’s question to a useful result.",
      moments: [
        {
          who: "Network",
          what: "Shares the directory and learning guides with member organizations.",
        },
        {
          who: "Member shelter",
          what: "Keeps applications and placement decisions in its own process and confirms adoptions when asked.",
        },
        {
          who: "Network",
          what: "Tells ShelterPawtners where members still face repeat work.",
        },
      ],
      note: "Example only. It describes a possible way to use what exists today.",
    },
    stepsTitle: "How to take part",
    steps: [
      {
        title: "Look at the directory",
        body: "Check how your members appear and let them know they can claim a listing.",
      },
      {
        title: "Share what is useful",
        body: "Point members to guidance that fits their own workflows.",
      },
      {
        title: "Tell us what is hard",
        body: "Contact support with the extra work your members face after placement.",
      },
    ],
    faq: [
      {
        q: "Is there a network account?",
        a: "Not yet. Contact support to tell us what a network would need.",
      },
      {
        q: "Does a listing mean ShelterPawtners endorses an organization?",
        a: "No. Listings are prepared from information the organization publishes. A listing is not an endorsement or a verification.",
      },
      {
        q: "Does this change how members place pets?",
        a: "No. Adoption applications and placement decisions stay in each organization’s existing process.",
      },
    ],
    closing: {
      title: "Tell us where members lose time.",
      body: "A short note about one repeated task is enough to start.",
    },
    notice: noSignup,
  },
  {
    slug: "volunteers-and-community",
    kind: "resource",
    tone: "community",
    plate: "petbiz",
    photo: {
      src: "images/placeholder/rave-hero.webp",
      alt: "A dog being stroked by a person at a crowded outdoor event",
    },
    label: "Volunteers and community",
    title: "Help the shelters near you, starting with what they ask for.",
    lead: "You can find local adoption events, read practical adoption guidance and share it with people thinking about adopting. You do not need an account to browse any of it.",
    primary: { label: "Find local events", to: "/events" },
    secondary: { label: "Find a shelter near you", to: "/shelters" },
    teaser: {
      headline: "Find events, read guides and ask shelters what they need.",
      points: [
        "Adoption days, festivals and markets in one place",
        "Practical adoption and pet care guidance",
        "No account needed to browse",
      ],
    },
    benefitsTitle: "Ways to help today",
    benefits: [
      {
        icon: "users",
        title: "Find local events",
        body: "Browse adoption days, festivals and markets, and go meet the people and pets in person.",
      },
      {
        icon: "passport",
        title: "Share reliable guidance",
        body: "Send practical adoption and care guides to a friend who is thinking about adopting.",
      },
      {
        icon: "heart",
        title: "Ask shelters directly",
        body: "Needs for fostering, volunteering and supplies change. A shelter or rescue can tell you what it needs this week.",
      },
      {
        icon: "free",
        title: "Free to browse",
        body: "Events and guides are open to everyone, with no account or payment card.",
      },
    ],
    example: {
      kind: "timeline",
      title: "One way to help",
      lead: "A small path from curiosity to a useful act.",
      moments: [
        {
          who: "You",
          what: "Find an adoption event near you in the events listing.",
        },
        {
          who: "Shelter or rescue",
          what: "Tells you what it needs, such as fostering, time or supplies.",
        },
        {
          who: "You",
          what: "Share a guide with someone who is thinking about adopting.",
        },
      ],
      note: "Example only. It describes a possible way to help, not a program we run.",
    },
    stepsTitle: "How to get started",
    steps: [
      {
        title: "Pick an event or a shelter",
        body: "Use the events listing or the Michigan directory to find one near you.",
      },
      {
        title: "Ask what it needs",
        body: "Contact the organization directly about fostering, volunteering or supplies.",
      },
      {
        title: "Share what you learn",
        body: "Pass practical guidance to people who are weighing an adoption.",
      },
    ],
    faq: [
      {
        q: "Does ShelterPawtners place volunteers?",
        a: "No. We do not match or schedule volunteers today. Ask the shelter or rescue directly.",
      },
      {
        q: "Can I donate through ShelterPawtners?",
        a: "No. ShelterPawtners accepts no direct charitable donations today. We encourage giving directly to the shelter you care about.",
      },
      {
        q: "Do I need an account?",
        a: "No. Browsing events and guides is open to everyone.",
      },
    ],
    closing: {
      title: "Start with one guide or one event.",
      body: "Small acts add up. Pick the one that suits you.",
    },
  },
];

/** The landing page that explains each signup account type. */
export const landingSlugForAccount = {
  guardian: "guardians",
  shelter: "shelters-and-rescues",
  petbiz: "pet-businesses",
  rave_vendor: "human-businesses",
} as const;

/** The four signup audiences: home switcher, directory cards and registration links. */
export const personaLandings = signupLandings;

/** Every landing page, signup audiences first. */
export const allLandings: PersonaLanding[] = [
  ...signupLandings,
  ...resourceLandings,
];

export function findPersonaLanding(slug: string) {
  return allLandings.find((landing) => landing.slug === slug);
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
