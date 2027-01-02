/**
 * Shelter pets (issue 607 S1/S3): the five-step flow and the pet grid. The database
 * owns the rules; these types and helpers label and format for the screens.
 */
import type { BadgeTone } from "../design/ui";
import type { ReportCard } from "./adopted-out";

export type PetStatus =
  "draft" | "adoptable" | "waiting_for_guardian" | "adopted" | "withdrawn";

export type InviteStatus =
  | "not_sent"
  | "code_issued"
  | "sending"
  | "sent"
  | "email_failed"
  | "declined"
  | "expired"
  | "needs_review"
  | "accepted"
  | "withdrawn";

export type HealthFact = { fact: string; reported_on: string };

/** One row of list_shelter_pets. */
export type ShelterPet = {
  shelter_pet_id: string;
  pet_id: string;
  shelter_organization_id: string;
  pet_status: PetStatus;
  invite_status: InviteStatus | null;
  pet_name: string;
  species: string;
  breed: string | null;
  sex: string | null;
  approximate_birth_date: string | null;
  microchip_number: string | null;
  source_animal_id: string | null;
  photo_path: string | null;
  report_card: ReportCard;
  certified_at: string | null;
  certified_by_name: string | null;
  health_facts: HealthFact[] | null;
  needs_recertify: boolean;
  certificate_code: string | null;
  activation_id: string | null;
  adopter_name: string | null;
  adopter_email: string | null;
  adoption_date: string | null;
  signup_code: string | null;
  expires_at: string | null;
  adopted_at: string | null;
  can_edit: boolean;
  can_set_adoptable: boolean;
  can_name_guardian: boolean;
  can_send: boolean;
  can_remind: boolean;
  can_issue_code: boolean;
  can_correct_email: boolean;
  can_withdraw_invite: boolean;
  can_withdraw_pet: boolean;
  created_at: string;
  total_count: number;
};

/**
 * Invitation emails stay off until the sender is deployed and its wording is
 * approved: a queued invitation would be mailed once the sender is switched on.
 */
export const emailInvitesEnabled =
  import.meta.env.VITE_ADOPTION_EMAIL_INVITES_ENABLED === "true";

/** The certification wording shown is a placeholder until an attorney reviews it. */
export const certificationStatementVersion = "shelter-pet-v1";

export const petStatus: Record<PetStatus, [label: string, tone: BadgeTone]> = {
  draft: ["Not advertised yet", "neutral"],
  adoptable: ["Adoptable", "info"],
  waiting_for_guardian: ["Waiting for Guardian", "warning"],
  adopted: ["Adopted", "success"],
  withdrawn: ["Withdrawn", "neutral"],
};

export const inviteStatus: Record<
  InviteStatus,
  [label: string, tone: BadgeTone]
> = {
  not_sent: ["Not sent", "neutral"],
  code_issued: ["Code ready", "info"],
  sending: ["Sending", "info"],
  sent: ["Sent", "info"],
  email_failed: ["Email failed", "danger"],
  declined: ["Declined", "warning"],
  expired: ["Expired", "warning"],
  needs_review: ["Needs review", "danger"],
  accepted: ["Accepted", "success"],
  withdrawn: ["Invitation withdrawn", "neutral"],
};

export const healthFactLabels: [fact: string, label: string][] = [
  ["spayed_neutered", "Spayed or neutered"],
  ["microchipped", "Microchipped"],
  ["rabies_vaccine", "Rabies vaccine"],
  ["core_vaccines", "Core vaccines"],
  ["parasite_treatment", "Parasite treatment"],
  ["vet_exam", "Vet exam"],
];

/**
 * A returned pet has one row for each stay at the shelter. The newest row is the
 * pet as it is now; the older ones are its history.
 */
export function petStays(rows: ShelterPet[]) {
  const stays = new Map<string, ShelterPet[]>();
  for (const row of rows) {
    const list = stays.get(row.pet_id);
    if (list) list.push(row);
    else stays.set(row.pet_id, [row]);
  }
  return [...stays.values()].map((list) => {
    const [current, ...earlier] = [...list].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    );
    return { current, earlier };
  });
}

export const hasReportCard = (pet: ShelterPet) =>
  Object.keys(pet.report_card ?? {}).length > 0;

export const isCertified = (pet: ShelterPet) =>
  !!pet.certified_at && !pet.needs_recertify;

export type StepId = "add" | "report" | "certify" | "advertise" | "adopted";

/** The step to work on now. Advertising is optional once a Guardian is named. */
export function currentStep(pet: ShelterPet): StepId | null {
  if (pet.pet_status === "adopted" || pet.pet_status === "withdrawn")
    return null;
  if (pet.pet_status === "waiting_for_guardian") return "adopted";
  if (!hasReportCard(pet)) return "report";
  if (!isCertified(pet)) return "certify";
  if (pet.pet_status === "draft") return "advertise";
  return "adopted";
}

export function nextStepLabel(pet: ShelterPet): string {
  if (pet.invite_status === "needs_review") return "Needs review";
  if (pet.pet_status === "waiting_for_guardian") return "Hand over the card";
  switch (currentStep(pet)) {
    case "report":
      return "Report card";
    case "certify":
      return "Certify";
    case "advertise":
      return "Advertise";
    case "adopted":
      return "Name the Guardian";
    default:
      return "";
  }
}

/** Readable message for the shelter pet commands' errors. */
export function shelterPetErrorMessage(
  error: { code?: string; message?: string; hint?: string } | null,
): string {
  if (!error) return "";
  if (error.code === "42501")
    return "Only active staff of a verified shelter or rescue can do that.";
  if (error.code === "22023" && error.message) return error.message;
  if (error.code === "23505" || error.hint === "animal_id_in_use")
    return "Another pet already has this shelter animal ID.";
  switch (error.hint) {
    case "paperwork_needed":
      return "Upload the adoption paperwork first.";
    case "certify_first":
      return "Certify the pet’s current details first.";
    case "guardian_already_named":
      return "A Guardian is already named for this pet. Reload to see them.";
    case "adopted":
      return "This pet has been adopted, so it can no longer be changed here.";
    case "withdrawn":
      return "This pet was withdrawn, so it can no longer be changed.";
    case "too_many_corrections":
      return "The email was corrected too many times. Withdraw the invitation and name the Guardian again.";
  }
  if (error.code === "23514") return "This can no longer be changed.";
  return "That didn’t save. Check your connection and try again.";
}
