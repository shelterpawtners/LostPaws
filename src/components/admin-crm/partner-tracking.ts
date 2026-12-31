import { supabase } from "../../lib/supabase";

export const stageText = {
  new: "New",
  contacted: "Contacted",
  onboarding: "Onboarding",
  active: "Active",
  at_risk: "At risk",
} as const;
export type Stage = keyof typeof stageText;

export const contactText = {
  call: "Call",
  email: "Email",
  visit: "Visit",
  note: "Note",
} as const;
export type ContactKind = keyof typeof contactText;

export type Tracking = {
  organization_id: string;
  stage: Stage;
  next_follow_up_on: string | null;
  last_contact_on: string | null;
  last_contact_kind: ContactKind | null;
};

export type PartnerNote = {
  note_id: string;
  kind: ContactKind;
  body: string;
  occurred_on: string;
  author_name: string | null;
};

export type PartnerEvent = {
  event_id: number;
  action: string;
  actor_name: string | null;
  details: Record<string, string | number | boolean>;
  created_at: string;
};

/** Today in Royal Oak, as the database counts it. */
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Detroit" }).format(
    new Date(),
  );

/** A date with no time, such as a follow-up day. */
export const calendarDate = (day: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${day}T00:00:00Z`));

/** Stage and follow-up for every partner; 100 at a time. */
export async function loadTracking() {
  const all = new Map<string, Tracking>();
  for (;;) {
    const { data, error } = await supabase!.rpc("platform_partner_tracking", {
      p_limit: 100,
      p_offset: all.size,
    });
    if (error) throw error;
    const rows = (data ?? []) as (Tracking & { total_count: number })[];
    for (const row of rows) all.set(row.organization_id, row);
    if (rows.length < 100 || all.size >= rows[0].total_count) return all;
  }
}
