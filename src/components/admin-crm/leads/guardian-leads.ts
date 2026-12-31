export const stageText = {
  new: "New",
  contacted: "Contacted",
  joined: "Joined",
  declined: "Declined",
  opted_out: "Opted out",
  expired: "Expired",
} as const;
export type LeadStage = keyof typeof stageText;

/** The stages still being followed up; only these take a follow-up date. */
export const openStages: readonly LeadStage[] = ["new", "contacted"];

/** One row of platform_guardian_leads. */
export type Lead = {
  activation_id: string;
  shelter_organization_id: string;
  shelter_name: string;
  pet_name: string;
  species: string;
  adopter_name: string | null;
  adopter_email: string | null;
  stage: LeadStage;
  named_at: string;
  invited_at: string | null;
  next_follow_up_on: string | null;
  contact_removed: boolean;
};

/** One row of platform_guardian_lead_notes. */
export type LeadNote = {
  note_id: string;
  kind: "call" | "email" | "visit" | "note";
  body: string;
  occurred_on: string;
  author_name: string | null;
};

/** platform_guardian_lead_settings. */
export type ReminderSettings = {
  enabled: boolean;
  reminder_days: number[];
  shelter_alert_day: number;
};

/** "3, 10, 30" as days, or null when the database would refuse them. */
export function parseDays(text: string): number[] | null {
  const parts = text.split(",").map((part) => part.trim());
  const days = parts.map(Number);
  const fine =
    parts.every((part) => /^\d+$/.test(part)) &&
    days.length <= 29 &&
    days.every((day) => day >= 1 && day <= 365) &&
    new Set(days).size === days.length;
  return fine ? days.sort((a, b) => a - b) : null;
}
