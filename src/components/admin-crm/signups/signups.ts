/** One row of platform_signups. */
export type Signup = {
  member_id: string;
  full_name: string | null;
  email: string | null;
  joined_at: string;
  arrived_as: string;
  sign_up_method: string;
  email_confirmed: boolean;
  profile_completed: boolean;
  profile_missing: string[];
  city: string | null;
  postal_code: string | null;
  pet_count: number;
  opened_count: number;
  claimed_count: number;
  last_active_at: string | null;
  review_reasons: string[];
};

export const MEASURES = [
  "signups",
  "email_confirmed",
  "profile_completed",
  "added_pet",
  "opened_offer",
  "claimed_offer",
  "needs_look",
] as const;
export type Measure = (typeof MEASURES)[number];
export type Days = 1 | 7 | 30;

/** One row of platform_signup_totals. */
export type SignupTotal = {
  window_days: number;
  measure: string;
  total: number;
};

export const MEASURE_LABEL: Record<Measure, string> = {
  signups: "Sign-ups",
  email_confirmed: "Confirmed email",
  profile_completed: "Completed profile",
  added_pet: "Added a first pet",
  opened_offer: "Opened a first offer",
  claimed_offer: "Claimed a first offer",
  needs_look: "Needs a look",
};

export const REASON_LABEL: Record<string, string> = {
  email_unconfirmed: "Email not confirmed after a day",
  signup_burst: "Many sign-ups close together",
  no_activity: "No activity a week after joining",
};

export const ARRIVED_LABEL: Record<string, string> = {
  adoption_invitation: "Shelter adoption invitation",
  guardian_invitation: "Guardian invitation",
  guardian: "Guardian sign-up",
  shelter: "Shelter sign-up",
  petbiz: "Business sign-up",
  rave_vendor: "Vendor sign-up",
};

export const reasonsText = (row: Signup) =>
  row.review_reasons.map((code) => REASON_LABEL[code] ?? code).join("; ");

export const measureTotal = (
  totals: SignupTotal[],
  days: Days,
  measure: Measure,
) =>
  totals.find((t) => t.window_days === days && t.measure === measure)?.total ??
  0;
