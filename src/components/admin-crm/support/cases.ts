import type { BadgeTone } from "../../../design/ui";

/** One row of platform_support_cases. */
export type SupportCase = {
  ticket_id: string;
  reference_code: string;
  subject: string;
  description: string;
  category: string;
  severity: string;
  status: string;
  is_open: boolean;
  outcome: string | null;
  member_id: string;
  member_name: string | null;
  member_email: string | null;
  personas: string[];
  organization_names: string[];
  pet_id: string | null;
  pet_name: string | null;
  offer_title: string | null;
  business_name: string | null;
  opened_by_admin: boolean;
  created_at: string;
  updated_at: string;
  handled_at: string | null;
};

/** One row of platform_support_case_history. */
export type CaseEntry = {
  entry_id: string;
  kind: string;
  author_name: string | null;
  from_member: boolean;
  is_internal: boolean;
  body: string | null;
  details: Record<string, string> | null;
  created_at: string;
};

export const typeText: Record<string, string> = {
  card_use: "Using a ShelterCARD",
  marketplace_offer: "Offers or billing",
  adoption_verification: "Adoption proof",
  pledge_donation: "Pledges or donations",
  account_auth: "Account or sign-in",
  bug: "Something broken",
  privacy_safety: "Privacy or safety",
  ui_accessibility: "Accessibility",
  suggestion: "Idea or feedback",
  other: "Something else",
};

/** Color groups the statuses: new, being worked, waiting on them, handled. */
export const statusText: Record<string, [BadgeTone, string]> = {
  new: ["info", "New"],
  triaged: ["warning", "Reviewed"],
  investigating: ["warning", "Working on it"],
  queued_for_fix: ["warning", "Fix planned"],
  monitoring: ["warning", "Watching"],
  waiting_on_user: ["brand", "Waiting on them"],
  resolved: ["success", "Resolved"],
  closed: ["neutral", "Closed"],
};

export const urgencyText: Record<string, [BadgeTone, string]> = {
  p0: ["danger", "Urgent"],
  p1: ["danger", "High"],
  p2: ["warning", "Raised"],
  p3: ["neutral", "Normal"],
};

export const outcomeText: Record<string, [BadgeTone, string]> = {
  answered: ["success", "Question answered"],
  fixed: ["success", "Problem fixed"],
  record_corrected: ["success", "Record corrected"],
  use_reversed: ["success", "Offer use reversed"],
  referred: ["info", "Passed to someone else"],
  duplicate: ["neutral", "Same as another case"],
  no_reply: ["warning", "They did not reply"],
  declined: ["danger", "Could not help"],
  no_action: ["neutral", "No action needed"],
};

const personaText: Record<string, string> = {
  guardian: "Guardian",
  shelter: "Shelter or rescue",
  business: "Business",
  administrator: "Administrator",
};
export const personas = (row: SupportCase) =>
  row.personas.length
    ? row.personas.map((p) => personaText[p] ?? p)
    : ["Member"];

export const label = (
  map: Record<string, string | [BadgeTone, string]>,
  code: string,
) => {
  const entry = map[code];
  return Array.isArray(entry) ? entry[1] : (entry ?? code.replaceAll("_", " "));
};

export const isDone = (status: string) =>
  status === "resolved" || status === "closed";

/** What one change says in the history. */
export function entryText(entry: CaseEntry): string {
  const d = entry.details ?? {};
  switch (entry.kind) {
    case "created":
      return "Opened by an administrator";
    case "triaged":
      return d.field === "category"
        ? `Type changed from ${label(typeText, d.from)} to ${label(typeText, d.to)}`
        : "Reviewed";
    case "severity_changed":
      return `Urgency changed from ${label(urgencyText, d.from)} to ${label(urgencyText, d.to)}`;
    default:
      if (!d.to) return label({}, entry.kind);
      return `${
        d.from === d.to
          ? "Outcome changed"
          : `Status changed from ${label(statusText, d.from)} to ${label(statusText, d.to)}`
      }${d.outcome ? `: ${label(outcomeText, d.outcome)}` : ""}`;
  }
}
