import type { BadgeTone } from "../../../design/ui";

/** One row of platform_pets. */
export type AdminPet = {
  pet_id: string;
  pet_name: string | null;
  species: string | null;
  breed: string | null;
  sex: string | null;
  life_status: string;
  record_status: string;
  created_at: string;
  home: "guardian" | "shelter" | "none";
  guardian_id: string | null;
  guardian_name: string | null;
  guardian_email: string | null;
  guardian_count: number;
  shelter_organization_id: string | null;
  shelter_name: string | null;
  card_state: "active" | "stopped" | "none";
  certificate_code: string | null;
  card_issued_at: string | null;
  adoption_state: string;
  claimed_count: number;
  redeemed_count: number;
  reversed_count: number;
  open_case_count: number;
  case_count: number;
  look_reasons: string[];
};

/** platform_pet_record: what stands behind one pet. */
export type AdminPetRecord = {
  microchips: { number: string; state: string }[];
  guardians: {
    member_id: string;
    name: string | null;
    email: string | null;
    relationship: string;
    status: string;
    started_at: string;
    ended_at: string | null;
    end_reason: string | null;
  }[];
  shelters: {
    organization_id: string;
    name: string;
    status: string;
    started_at: string;
    ended_at: string | null;
    shelter_reference: string | null;
  }[];
  adoptions: {
    shelter_name: string;
    status: string;
    path: string;
    adoption_date: string | null;
    verified_at: string;
    reason: string | null;
  }[];
  cards: {
    code: string;
    stands: boolean;
    shelter_name: string;
    issued_at: string;
    revoked_at: string | null;
    reason: string | null;
  }[];
  moves: {
    move_id: string;
    kind: string;
    status: string;
    shelter_name: string | null;
    reason: string | null;
    requested_at: string;
    decided_at: string | null;
    note: string | null;
  }[];
  disputes: {
    redemption_id: string;
    business_name: string;
    offer_title: string;
    note: string | null;
    reported_at: string;
    open: boolean;
    outcome: "upheld" | "rejected" | null;
  }[];
  cases: {
    ticket_id: string;
    reference: string;
    subject: string;
    category: string;
    severity: string;
    status: string;
    about: "pet" | "card" | "guardian";
    reporter_name: string | null;
    created_at: string;
  }[];
  pledges: {
    pledge_id: string;
    business_name: string | null;
    offer_title: string;
    recipient_name: string | null;
    amount_minor: number;
    currency_code: string;
    status: string;
    reversed: boolean;
    created_at: string;
  }[];
};

export const words = (code: string) =>
  code.charAt(0).toUpperCase() + code.slice(1).replaceAll("_", " ");

export const homeText: Record<AdminPet["home"], string> = {
  guardian: "With a Guardian",
  shelter: "In shelter care",
  none: "No home on record",
};

export const cardText: Record<AdminPet["card_state"], [BadgeTone, string]> = {
  active: ["success", "ShelterCARD active"],
  stopped: ["danger", "ShelterCARD stopped"],
  none: ["neutral", "No ShelterCARD"],
};

export const adoptionText: Record<string, string> = {
  verified: "Verified",
  under_review: "In review",
  ended: "Ended",
  revoked: "Revoked",
  waiting: "Waiting for a decision",
  none: "Not verified",
};

const lookText: Record<string, string> = {
  support_open: "Open support case",
  use_disputed: "Business disputes a use",
  move_open: "Move waiting for the shelter",
  rehome_review: "Rehoming to review",
  proof_waiting: "Adoption proof waiting",
  no_home: "No Guardian or shelter",
};
export const lookReasons = (pet: AdminPet) =>
  pet.look_reasons.map((r) => lookText[r] ?? words(r)).join(", ");

export const pledgeText = (pledge: AdminPetRecord["pledges"][number]) =>
  pledge.reversed ? "Reversed" : words(pledge.status);
