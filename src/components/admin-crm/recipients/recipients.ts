// Issue 607: who may receive shelter pledges. Pure rules for the record form;
// the database decides again in private.giveback_recipient_is_authorized.
import type { Database } from "../../../../supabase/types/database";

type Row = Database["public"]["Tables"]["donation_recipients"]["Row"];
export type Recipient = Pick<
  Row,
  | "id"
  | "organization_id"
  | "public_name"
  | "designation"
  | "ein"
  | "provider_recipient_id"
  | "authorization_reference"
  | "authorized_at"
  | "ag_registration_checked_on"
  | "ag_registration_reference"
  | "eligibility_status"
> & { can_receive: boolean; name_shared: boolean; pledged_minor: number };

export const statusText: Record<string, string> = {
  pending: "Not ready",
  eligible: "Approved",
  suspended: "Paused",
  ineligible: "Not eligible",
};
export const statusEffect: Record<string, string> = {
  pending: "Pledges for this shelter are recorded and wait.",
  eligible:
    "Businesses and Guardians can see this name, and pledges to it can be paid.",
  suspended: "New pledges are recorded and wait until you approve it again.",
  ineligible: "It can’t be chosen. Pledges already in its name wait.",
};

export type RecipientForm = {
  name: string;
  designation: string;
  organizationId: string;
  ein: string;
  everyOrgId: string;
  permission: string;
  permissionOn: string;
  registrationOn: string;
  registration: string;
  status: string;
};

/** The calendar day in Detroit, as YYYY-MM-DD. */
export const detroitDay = (value: string | Date) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Detroit" });

export const formFor = (row?: Recipient): RecipientForm => ({
  name: row?.public_name ?? "",
  designation: row?.designation ?? "",
  organizationId: row?.organization_id ?? "",
  ein: row?.ein ?? "",
  everyOrgId: row?.provider_recipient_id ?? "",
  permission: row?.authorization_reference ?? "",
  permissionOn: row?.authorized_at ? detroitDay(row.authorized_at) : "",
  registrationOn: row?.ag_registration_checked_on ?? "",
  registration: row?.ag_registration_reference ?? "",
  status: row?.eligibility_status ?? "pending",
});

/** What still keeps a recipient from being approved. */
export function missingFacts(form: RecipientForm) {
  const missing: string[] = [];
  if (!form.name.trim()) missing.push("public name");
  if (!form.ein.trim()) missing.push("EIN");
  if (!form.permission.trim() || !form.permissionOn)
    missing.push("written permission and its date");
  if (!form.registrationOn) missing.push("charity registration check");
  return missing;
}

export type Problems = Partial<Record<keyof RecipientForm, string>>;

/** The first thing wrong with each field; empty when it can be saved. */
export function formProblems(form: RecipientForm, today: string): Problems {
  const problems: Problems = {};
  if (form.name.trim().length < 2) problems.name = "Enter the public name.";
  if (form.designation.trim().length === 1)
    problems.designation = "Use at least two letters, or leave it empty.";
  if (form.ein.trim() && !/^\d{2}-\d{7}$/.test(form.ein.trim()))
    problems.ein = "Write the EIN like 12-3456789.";
  if (form.permission.trim() && !form.permissionOn)
    problems.permissionOn = "Enter the date they signed.";
  if (!form.permission.trim() && form.permissionOn)
    problems.permission = "Say where the signed permission is kept.";
  if (form.permissionOn > today)
    problems.permissionOn = "The date can’t be in the future.";
  if (form.registrationOn > today)
    problems.registrationOn = "The date can’t be in the future.";
  if (form.status === "eligible") {
    const missing = missingFacts(form);
    if (missing.length)
      problems.status = `Still needed before you approve it: ${missing.join(", ")}.`;
  }
  return problems;
}

/** The whole record: the database replaces every field on each save. */
export const recipientTerms = (form: RecipientForm) => ({
  public_name: form.name.trim(),
  designation: form.designation.trim(),
  organization_id: form.organizationId,
  ein: form.ein.trim(),
  provider_recipient_id: form.everyOrgId.trim(),
  authorization_reference: form.permission.trim(),
  // Noon UTC is the same calendar day in Detroit.
  authorized_at: form.permissionOn ? `${form.permissionOn}T12:00:00Z` : "",
  ag_registration_checked_on: form.registrationOn,
  ag_registration_reference: form.registration.trim(),
  eligibility_status: form.status,
});

export function saveProblem(error: { hint?: string | null }) {
  return error.hint === "recipient_exists"
    ? "This shelter already has a recipient record. Go back to the list and edit that one."
    : "That could not be saved. Check the details and try again.";
}
