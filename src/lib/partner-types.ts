// DEC-7 (issue 607): every Pawtner picks one type. Organization type codes are
// platform-owned (L3 guard), so the choice maps to the two existing onboarding
// kinds and an existing partner category. No schema change.

export const partnerTypes = [
  {
    id: "pet_business",
    label: "Pet business",
    copy: "Grooming, training, boarding, supplies and food.",
    kind: "petbiz",
    category: "pet_services",
    offersFirst: true,
  },
  {
    id: "local_business",
    label: "Local business",
    copy: "Restaurants, services and other Pawtners near you.",
    kind: "rave_vendor",
    category: "community_business",
    offersFirst: true,
  },
  {
    id: "veterinary",
    label: "Veterinary",
    copy: "Clinics, wellness and rehabilitation.",
    kind: "petbiz",
    category: "veterinary",
    offersFirst: true,
  },
  {
    id: "sponsor",
    label: "Sponsor",
    copy: "Back adoption programs and events.",
    kind: "rave_vendor",
    category: "events",
    offersFirst: false,
  },
  {
    id: "welfare_network",
    label: "Animal welfare network",
    copy: "Coalitions that connect shelters and rescues.",
    kind: "rave_vendor",
    category: "other",
    offersFirst: false,
  },
  {
    id: "technology",
    label: "Technology provider",
    copy: "Software and tools for pet care and shelters.",
    kind: "petbiz",
    category: "technology",
    offersFirst: false,
  },
  {
    id: "volunteer",
    label: "Volunteer or community",
    copy: "Volunteer groups and community organizers.",
    kind: "rave_vendor",
    category: "other",
    offersFirst: false,
  },
] as const;

export type PartnerType = (typeof partnerTypes)[number];
export type PartnerTypeId = PartnerType["id"];

export const partnerTypeStorageKey = "sp_partner_type";

export const findPartnerType = (id: unknown): PartnerType | undefined =>
  partnerTypes.find((type) => type.id === id);

export const partnerSignupPath = (type: PartnerType) =>
  `/register?type=${type.kind}&partner=${type.id}`;
