// Pawtner give-back (issue 581, GB 1A–6A). Pure helpers: the default-off flag, whole-cent
// input parsing and the one approved 5A disclosure. Nothing here moves money.
import { toHundredths } from "./structured-offer";

/** Local QA only: a dev server (never a production build) may turn it on per browser. */
function devPreviewOn() {
  if (!import.meta.env.DEV) return false;
  try {
    return globalThis.localStorage?.getItem("sp-qa-giving") === "on";
  } catch {
    return false;
  }
}

/** Default OFF. Until go-live, every public surface keeps "Donations coming soon". */
export const givingCommitmentsEnabled =
  import.meta.env.VITE_GIVING_COMMITMENTS_ENABLED === "true" || devPreviewOn();

export const giveBackComingSoon = "Donations coming soon";

/** Matches the database limits in create_partner_giveback_commitment. */
export const giveBackLimits = {
  maxAmountMinor: 100_000,
  maxCapMinor: 1_000_000,
  maxDays: 366,
} as const;

/** The facts the disclosure needs, as public_offer_giveback returns them. */
export type GiveBackFacts = {
  partnerName: string;
  amountMinor: number;
  monthlyCapMinor: number;
  startsOn: string; // YYYY-MM-DD, Detroit calendar date
  endsOn: string; // YYYY-MM-DD, inclusive
  recipientName: string;
  recipientDesignation: string | null;
  givingPartnerName: string;
};

/** "$1", "$1.50", "$1,000": integer cents in, no floating-point division. */
export function formatUsdMinor(minor: number) {
  if (!Number.isSafeInteger(minor) || minor < 0)
    throw new Error("Invalid cents");
  const dollars = Math.floor(minor / 100).toLocaleString("en-US");
  const cents = minor % 100;
  return cents === 0
    ? `$${dollars}`
    : `$${dollars}.${String(cents).padStart(2, "0")}`;
}

const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function parseDay(day: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error("Invalid date");
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/** "Dec 1 to Dec 31, 2026", or "Dec 1, 2026 to Jan 31, 2027" across years. */
export function giveBackDateRange(startsOn: string, endsOn: string) {
  const a = parseDay(startsOn);
  const b = parseDay(endsOn);
  const start = `${months[a.month - 1]} ${a.day}`;
  const end = `${months[b.month - 1]} ${b.day}, ${b.year}`;
  return a.year === b.year
    ? `${start} to ${end}`
    : `${start}, ${a.year} to ${end}`;
}

/** The bold first sentence of 5A, without its full stop; also the Guardian "Gives back" line. */
export function giveBackHeadline(
  facts: Pick<GiveBackFacts, "partnerName" | "amountMinor" | "monthlyCapMinor">,
) {
  return `${facts.partnerName} gives ${formatUsdMinor(facts.amountMinor)} for each ShelterCARD reward used, up to ${formatUsdMinor(facts.monthlyCapMinor)} a month`;
}

/** The approved 5A disclosure, split into its bold lead and the rest. */
export function giveBackDisclosure(facts: GiveBackFacts) {
  const recipient = facts.recipientDesignation
    ? `${facts.recipientName} ${facts.recipientDesignation}`
    : facts.recipientName;
  const lead = `${giveBackHeadline(facts)}, from ${giveBackDateRange(facts.startsOn, facts.endsOn)}.`;
  const body =
    `The gift is paid monthly to ${facts.givingPartnerName}, recommended for the ${recipient}, which has agreed to take part. ` +
    "Your purchase and your discount are not donations. " +
    "ShelterPawtners does not handle or keep any of this money. " +
    `Status: Pledged · Paid to ${facts.givingPartnerName} · Granted · Confirmed by the recipient.`;
  return { lead, body, text: `${lead} ${body}` };
}

/** The Pawtner's worst case for one month. */
export function giveBackCostLine(monthlyCapMinor: number) {
  return `At most ${formatUsdMinor(monthlyCapMinor)} this month.`;
}

const forbidden = [/100\s*%/i, /tax[-\s]?deductible/i, /\bgoes to\b/i];

/** Copy guard for give-back surfaces (5A): no "100%", tax claims or "goes to". */
export function giveBackCopyProblems(text: string) {
  return forbidden.filter((pattern) => pattern.test(text)).map(String);
}

export type GiveBackInput = {
  amount: string;
  cap: string;
  recipientId: string;
  startsOn: string;
  endsOn: string;
};

export type GiveBackTerms = {
  donation_recipient_id: string;
  amount_minor: number;
  monthly_cap_minor: number;
  starts_on: string;
  ends_on: string;
};

function dayNumber(day: string) {
  const { year, month, day: d } = parseDay(day);
  return Date.UTC(year, month - 1, d) / 86_400_000;
}

/** Validate the builder step. An empty amount means "no give-back" (the step is optional). */
export function parseGiveBack(
  input: GiveBackInput,
): { ok: true; terms: GiveBackTerms | null } | { ok: false; problem: string } {
  if (!input.amount.trim() && !input.cap.trim() && !input.recipientId)
    return { ok: true, terms: null };
  const amount = toHundredths(input.amount.replace(/^\$/, ""));
  if (amount === null || amount < 1 || amount > giveBackLimits.maxAmountMinor)
    return {
      ok: false,
      problem: "Enter an amount per reward from $0.01 to $1,000.",
    };
  const cap = toHundredths(input.cap.replace(/^\$/, ""));
  if (cap === null || cap < amount || cap > giveBackLimits.maxCapMinor)
    return {
      ok: false,
      problem:
        "Enter a monthly cap at least the amount per reward, up to $10,000.",
    };
  if (!input.recipientId)
    return { ok: false, problem: "Choose who receives the gift." };
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.startsOn) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.endsOn)
  )
    return { ok: false, problem: "Choose a start and end date." };
  const days = dayNumber(input.endsOn) - dayNumber(input.startsOn);
  if (days < 0)
    return {
      ok: false,
      problem: "The end date must be on or after the start date.",
    };
  if (days > giveBackLimits.maxDays)
    return { ok: false, problem: "A give-back runs for at most one year." };
  return {
    ok: true,
    terms: {
      donation_recipient_id: input.recipientId,
      amount_minor: amount,
      monthly_cap_minor: cap,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
    },
  };
}

/** "Pledged is not given": only recipient-confirmed cents count as given. */
export type GiveBackTotals = {
  currency_code: "USD";
  pledged_minor: number;
  paid_to_giving_partner_minor: number;
  confirmed_minor: number;
};
