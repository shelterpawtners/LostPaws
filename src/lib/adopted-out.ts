/**
 * Shelter adopted-out list and in-person sign-up codes (CL-07b, W-052).
 * The database owns the rules; these helpers format and parse for the UI.
 */

export type ReportCard = {
  color_markings?: string;
  weight?: string;
  weight_unit?: "lb" | "kg";
  altered_status?: "unknown" | "unaltered" | "spayed" | "neutered";
  good_with_dogs?: Compatibility;
  good_with_cats?: Compatibility;
  good_with_kids?: Compatibility;
  energy_level?: "low" | "medium" | "high";
  personality?: string;
  care_notes?: string;
};
export type Compatibility = "yes" | "no" | "not_tested";

export type AdoptedOutPet = {
  activation_id: string;
  status: string;
  source_adoption_id: string;
  source_animal_id: string | null;
  adopter_name: string | null;
  adopter_email: string | null;
  pet_name: string;
  species: string;
  breed: string | null;
  sex: string | null;
  approximate_birth_date: string | null;
  microchip_number: string | null;
  adoption_date: string;
  report_card: ReportCard;
  signup_code: string | null;
  signup_code_issued_at: string | null;
  expires_at: string | null;
  accepted_at: string | null;
  conflict_reason: string | null;
  can_issue_code: boolean;
  can_edit: boolean;
  can_withdraw: boolean;
};

const CODE = /^[0-9A-HJKMNP-TV-Z]{10}$/;

/** Mirrors private.cl07b_normalize_code: case, spaces, dashes, O→0, I/L→1. */
export function normalizeSignupCode(input: string): string | null {
  const v = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return CODE.test(v) ? v : null;
}

/** XXXXX-XXXXX, easier to read aloud and type. */
export function formatSignupCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

export const adoptionClaimPath = "/adopted";

/** The QR and printed link carry the code in the hash, so it never reaches a server log. */
export function adoptionClaimUrl(origin: string, code: string): string {
  return `${origin}${adoptionClaimPath}#code=${formatSignupCode(code)}`;
}

export function codeFromHash(hash: string): string {
  const match = /^#code=([0-9A-Za-z-]{10,16})$/.exec(hash);
  return match ? match[1] : "";
}

/** Drops empty fields so the database stores only what the shelter entered. */
export function cleanReportCard(card: ReportCard): ReportCard {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(card)) {
    const v = typeof value === "string" ? value.trim() : "";
    if (v) out[key] = v;
  }
  if (!out.weight) delete out.weight_unit;
  return out as ReportCard;
}

const compat: Record<Compatibility, string> = {
  yes: "Yes",
  no: "No",
  not_tested: "Not tested",
};
const altered: Record<NonNullable<ReportCard["altered_status"]>, string> = {
  unknown: "Unknown",
  unaltered: "Not spayed or neutered",
  spayed: "Spayed",
  neutered: "Neutered",
};
const energy: Record<NonNullable<ReportCard["energy_level"]>, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

/** Label/value rows in a fixed order; empty fields are hidden. */
export function reportCardRows(card: ReportCard): [string, string][] {
  const rows: [string, string | undefined][] = [
    ["Colour and markings", card.color_markings],
    [
      "Weight",
      card.weight
        ? `${card.weight} ${card.weight_unit ?? ""}`.trim()
        : undefined,
    ],
    [
      "Spayed or neutered",
      card.altered_status ? altered[card.altered_status] : undefined,
    ],
    ["Good with dogs", card.good_with_dogs && compat[card.good_with_dogs]],
    ["Good with cats", card.good_with_cats && compat[card.good_with_cats]],
    ["Good with children", card.good_with_kids && compat[card.good_with_kids]],
    ["Energy", card.energy_level && energy[card.energy_level]],
    ["Personality", card.personality],
    ["Care notes", card.care_notes],
  ];
  return rows.filter((row): row is [string, string] => !!row[1]);
}

const statusLabels: Record<string, string> = {
  staged: "Code not issued",
  invited: "Waiting for adopter",
  accepted: "Adopter signed up",
  declined: "Adopter declined",
  expired: "Code expired",
  withdrawn: "Withdrawn",
  conflict: "Needs review",
  purged: "Closed",
};
export function adoptionStatusLabel(status: string): string {
  return statusLabels[status] ?? "Unknown";
}

/** Readable message for the database's errors (SQLSTATE in `code`). */
export function adoptionErrorMessage(
  error: { code?: string; message?: string } | null,
): string {
  if (!error) return "";
  if (error.code === "42501")
    return "Only active staff of this shelter or rescue can do that.";
  if (error.code === "22023" && error.message) return error.message;
  if (error.code === "23514") return "This adoption can no longer be changed.";
  return "That didn’t save. Check your connection and try again.";
}

/**
 * Sign-up codes handed out and not yet used (W-053). The list only returns a
 * code while it is still unused, unexpired and not revoked, so a row with a
 * code is exactly one pending code.
 */
export function pendingSignupCodeCount(
  rows: Pick<AdoptedOutPet, "status" | "signup_code">[],
): number {
  return rows.filter((row) => row.status === "invited" && !!row.signup_code)
    .length;
}

/** "1 sign-up code not used yet", "3 sign-up codes not used yet". */
export function pendingSignupCodeLabel(count: number): string {
  if (count === 0) return "No sign-up codes waiting to be used";
  return `${count} sign-up ${count === 1 ? "code" : "codes"} not used yet`;
}
