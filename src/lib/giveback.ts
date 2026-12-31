// Pawtner give-back (issue 581, GB 1A–6A). Pure helpers: the default-off flag, whole-cent
// input parsing and the one approved 5A disclosure. Nothing here moves money.
import { pledgeRequired, toHundredths } from "./structured-offer";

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

/** The short public line: a pledge on every offer once pledges are on (D-062). */
export const pledgeTagline = givingCommitmentsEnabled
  ? "Every offer carries a shelter pledge"
  : giveBackComingSoon;

/** Owner, 2026-12-31: a pledge follows the shelter's donations to whoever accepts them. */
export const pledgePayeeNote =
  "If a shelter receives donations through another organization, such as a foundation, the pledge is paid to that organization for the shelter.";

/** Matches the database limits in create_partner_giveback_commitment. */
export const giveBackLimits = {
  minAmountMinor: 100,
  /** D-061: a Hero pledge is $5 or 5% of the sale, whichever is more. */
  heroAmountMinor: 500,
  heroBps: 500,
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
  /** null when the Guardian picks the shelter for a pet whose card has none. */
  recipientName: string | null;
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
  const fallback = facts.recipientName
    ? `for the ${[facts.recipientName, facts.recipientDesignation].filter(Boolean).join(" ")}, which has agreed to take part, when the card has none`
    : "for the shelter the Guardian picks from our list when the card has none";
  const lead = `${giveBackHeadline(facts)}, from ${giveBackDateRange(facts.startsOn, facts.endsOn)}.`;
  const body =
    `The gift is paid monthly to ${facts.givingPartnerName}, recommended for the shelter on the pet’s ShelterCARD, or ${fallback}. ` +
    `${pledgePayeeNote} ` +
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

export const smallestPledge = "The smallest pledge is $1 for each reward.";

export type GiveBackInput = {
  amount: string;
  cap: string;
  /** Empty when the Guardian picks. */
  recipientId: string;
  startsOn: string;
  endsOn: string;
};

/** The business's chosen shelter, or the Guardian's pick. Never both. */
export type GiveBackTerms = (
  { donation_recipient_id: string } | { recipient_by_guardian: true }
) & {
  amount_minor: number;
  monthly_cap_minor: number;
  starts_on: string;
  ends_on: string;
};

function dayNumber(day: string) {
  const { year, month, day: d } = parseDay(day);
  return Date.UTC(year, month - 1, d) / 86_400_000;
}

/** Check the amount, cap, shelter and dates of a pledge. Every offer needs one (D-062). */
export function parseGiveBack(
  input: GiveBackInput,
): { ok: true; terms: GiveBackTerms } | { ok: false; problem: string } {
  const amount = toHundredths(input.amount.replace(/^\$/, ""));
  if (amount !== null && amount < giveBackLimits.minAmountMinor)
    return {
      ok: false,
      problem: `${smallestPledge} Enter $1 or more.`,
    };
  if (amount === null || amount > giveBackLimits.maxAmountMinor)
    return {
      ok: false,
      problem: "Enter an amount per reward from $1 to $1,000.",
    };
  const cap = toHundredths(input.cap.replace(/^\$/, ""));
  if (cap === null || cap < amount || cap > giveBackLimits.maxCapMinor)
    return {
      ok: false,
      problem:
        "Enter a monthly cap at least the amount per reward, up to $10,000.",
    };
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
    return { ok: false, problem: "A pledge runs for at most one year." };
  return {
    ok: true,
    terms: {
      ...(input.recipientId
        ? { donation_recipient_id: input.recipientId }
        : { recipient_by_guardian: true as const }),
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

// ---------------------------------------------------------------------------
// Shelter donation (issue 583, Phase 1): the business enters a typical sale
// once and picks a percentage tile. The pledge is saved as the GB-1
// fixed_per_redemption amount (whole cents), so nothing is entered at the
// counter. Percentages are integer basis points (500 = 5%).

/** The three fixed tiles; 5% is the suggested one. */
export const pledgeTiles = [200, 500, 1000] as const;
export const suggestedPledgeBps = 500;

/** Matches the database checks in the GB-2 migration. */
export const pledgeLimits = {
  minTypicalMinor: 100,
  maxTypicalMinor: 1_000_000,
  /** Owner decision 2026-12-16: a pledge is 2% to 100% (a full match) of the typical sale. */
  minBps: 200,
  maxBps: 10_000,
  /** Pledges are reminded this many days before they end. */
  reminderDays: 30,
} as const;

/** Percent of a typical sale, in whole cents, rounded half up. Integer maths only. */
export function pledgeAmountMinor(typicalSaleMinor: number, bps: number) {
  if (!Number.isSafeInteger(typicalSaleMinor) || !Number.isSafeInteger(bps))
    throw new Error("Whole numbers only");
  return Math.floor((typicalSaleMinor * bps + 5_000) / 10_000);
}

/** What one use pledges: the percentage, or $1 (Hero: $5) when that is more. */
export function pledgeFor(
  typicalSaleMinor: number,
  choice: Pick<ShelterDonationInput, "choice" | "customPercent">,
) {
  const bps = chosenBps(choice);
  if (bps === null) return null;
  const share = pledgeAmountMinor(typicalSaleMinor, bps);
  const amount = Math.max(
    share,
    choice.choice === heroChoice
      ? giveBackLimits.heroAmountMinor
      : giveBackLimits.minAmountMinor,
  );
  // Any pledge that meets the Hero rule counts, whichever tile it came from.
  const hero =
    bps >= giveBackLimits.heroBps && amount >= giveBackLimits.heroAmountMinor;
  return { amount, bps, hero, raised: amount > share };
}

/** "5", "7.5" or "7.25%" to basis points; null when not a percentage. */
export function parsePercentBps(text: string) {
  return toHundredths(text.trim().replace(/%$/, "").trim());
}

/** 500 to "5%", 750 to "7.5%", 725 to "7.25%". */
export function formatPercentBps(bps: number) {
  const whole = Math.floor(bps / 100);
  const rest = bps % 100;
  if (!rest) return `${whole}%`;
  return `${whole}.${String(rest).padStart(2, "0").replace(/0$/, "")}%`;
}

/** "$3.00": always two decimals, for tile and per-reward maths. */
export function formatUsdCents(minor: number) {
  if (!Number.isSafeInteger(minor) || minor < 0)
    throw new Error("Invalid cents");
  const dollars = Math.floor(minor / 100).toLocaleString("en-US");
  return `$${dollars}.${String(minor % 100).padStart(2, "0")}`;
}

/** YYYY-MM-DD plus whole days, on the calendar (no time zone drift). */
export function addDays(day: string, days: number) {
  const { year, month, day: d } = parseDay(day);
  return new Date(Date.UTC(year, month - 1, d + days))
    .toISOString()
    .slice(0, 10);
}

/** The same calendar date `count` months later, clamped to that month's last day. */
export function addMonths(day: string, count: number) {
  const { year, month, day: d } = parseDay(day);
  const target = new Date(Date.UTC(year, month - 1 + count, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

/** The latest end date allowed: one year after the start, minus a day. */
export function latestPledgeEnd(startsOn: string) {
  return addDays(addMonths(startsOn, 12), -1);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string) {
  return dayNumber(to) - dayNumber(from);
}

/**
 * The live impact line, built only from the business's own numbers. It makes
 * no claim about what the rescue does with the money, and it says "pledged".
 */
export function pledgeImpactLine({
  rewardsPerMonth,
  amountMinor,
  monthlyCapMinor,
  recipientName,
}: {
  rewardsPerMonth: number;
  amountMinor: number;
  monthlyCapMinor: number | null;
  /** null when the Guardian picks. */
  recipientName: string | null;
}) {
  const uncapped = amountMinor * rewardsPerMonth;
  // D-055: only full pledges count, so the cap rounds down to whole pledges.
  const capped =
    monthlyCapMinor !== null && uncapped > monthlyCapMinor
      ? Math.floor(monthlyCapMinor / amountMinor) * amountMinor
      : uncapped;
  const rewards =
    rewardsPerMonth === 1 ? "1 reward" : `${rewardsPerMonth} rewards`;
  const total = formatUsdMinor(capped);
  const line = `At ${rewards} a month, about ${total} a month pledged. It goes to the shelter on each pet’s ShelterCARD, or to ${recipientName ?? "the shelter the Guardian picks"} when a card has none.`;
  return capped < uncapped
    ? `${line} At your monthly cap, the offer pauses.`
    : line;
}

/** The Hero Pawtner tile: $5 or 5%, whichever is more. */
export const heroChoice = "hero";

export type ShelterDonationInput = {
  /** "on" when a pledge already covers this offer, so there is none to set here. */
  covered?: string;
  typicalSale: string;
  /** "200", "500", "1000", "hero" or "custom". */
  choice: string;
  customPercent: string;
  cap: string;
  /** Empty when the Guardian picks. */
  recipientId: string;
  /** "on" to save this recipient as the account default (GB-3, issue 695). Optional. */
  makeDefault?: string;
  startsOn: string;
  endsOn: string;
};

export type ShelterDonationTerms = GiveBackTerms & {
  pledge_percent_bps: number;
  typical_sale_minor: number;
  pledge_level: "standard" | "hero";
};

/** Typical sale in cents, or null. Accepts "$1,250.50". */
export function parseTypicalSale(text: string) {
  return toHundredths(text.trim().replace(/^\$/, "").replace(/,/g, ""));
}

/** The percentage the input picks, or null. */
export function chosenBps(
  input: Pick<ShelterDonationInput, "choice" | "customPercent">,
) {
  if (input.choice === "custom") return parsePercentBps(input.customPercent);
  if (input.choice === heroChoice) return giveBackLimits.heroBps;
  const bps = Number(input.choice);
  return (pledgeTiles as readonly number[]).includes(bps) ? bps : null;
}

/** Validate the Shelter pledge step. null means a running pledge already covers the offer. */
export function parseShelterDonation(
  input: ShelterDonationInput,
):
  | { ok: true; terms: ShelterDonationTerms | null }
  | { ok: false; problem: string } {
  if (input.covered === "on") return { ok: true, terms: null };
  const typical = parseTypicalSale(input.typicalSale);
  if (
    typical === null ||
    typical < pledgeLimits.minTypicalMinor ||
    typical > pledgeLimits.maxTypicalMinor
  )
    return { ok: false, problem: "Enter a typical sale from $1 to $10,000." };
  const pledge = pledgeFor(typical, input);
  if (
    !pledge ||
    pledge.bps < pledgeLimits.minBps ||
    pledge.bps > pledgeLimits.maxBps
  )
    return {
      ok: false,
      problem: "Enter a percentage from 2% to 100% of the typical sale.",
    };
  const { amount, bps, hero } = pledge;
  if (amount > giveBackLimits.maxAmountMinor)
    return {
      ok: false,
      problem:
        "That is more than $1,000 per reward, the most one pledge can be. Choose a smaller percentage.",
    };
  const parsed = parseGiveBack({
    amount: (amount / 100).toFixed(2),
    cap: input.cap,
    recipientId: input.recipientId,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
  });
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    terms: {
      ...parsed.terms,
      pledge_percent_bps: bps,
      typical_sale_minor: typical,
      pledge_level: hero ? "hero" : "standard",
    },
  };
}

/** The status line on every pledge. Never "donated" or "given". */
export const pledgeStatusLine =
  "Pledged. Collection starts when the rescue confirms.";

/** Visible disclosure wherever giving offers are placed first. */
export const givingFirstNotice =
  "Offers that give back to shelters are shown first.";

/** Stable: offers with an active pledge first, each group keeping its order. */
export function givingFirst<T extends { offer_id: string }>(
  offers: readonly T[],
  givingIds: ReadonlySet<string>,
) {
  if (!givingIds.size) return [...offers];
  return [
    ...offers.filter((offer) => givingIds.has(offer.offer_id)),
    ...offers.filter((offer) => !givingIds.has(offer.offer_id)),
  ];
}

/** A Pawtner's own pledge, as partner_giveback_pledges returns it. */
export type PartnerPledge = {
  commitment_id: string;
  offer_id: string | null;
  offer_title: string | null;
  amount_minor: number;
  monthly_cap_minor: number;
  pledge_percent_bps: number | null;
  typical_sale_minor: number | null;
  starts_on: string;
  ends_on: string;
  days_left: number;
  recipient_name: string;
  used_minor: number;
  remaining_minor: number;
  /** warning: 80% used. paused: no room for one more full pledge. */
  budget_state: "open" | "warning" | "paused";
  pledge_level?: string;
};

/** "This month: $20 used, $40 of $60 left." */
export function pledgeBudgetLine(pledge: PartnerPledge) {
  const usd = (minor: number) => formatUsdMinor(Number(minor));
  return `This month: ${usd(pledge.used_minor)} used, ${usd(pledge.remaining_minor)} of ${usd(pledge.monthly_cap_minor)} left.`;
}

/** "Jun 15, 2027". */
export function pledgeDay(day: string) {
  const { year, month, day: d } = parseDay(day);
  return `${months[month - 1]} ${d}, ${year}`;
}

/** "5% of a $60 sale: $3.00 for each reward used, up to $60 a month, until Jun 15, 2027." */
export function pledgeSummary(pledge: PartnerPledge) {
  const each = formatUsdCents(Number(pledge.amount_minor));
  const basis =
    pledge.pledge_percent_bps && pledge.typical_sale_minor
      ? `${formatPercentBps(Number(pledge.pledge_percent_bps))} of a ${formatUsdMinor(Number(pledge.typical_sale_minor))} sale: `
      : "";
  return `${basis}${each} for each reward used, up to ${formatUsdMinor(Number(pledge.monthly_cap_minor))} a month, until ${pledgeDay(pledge.ends_on)}.`;
}

/** Pledges that end within the reminder window, soonest first. */
export function pledgesEndingSoon(
  pledges: readonly PartnerPledge[],
  withinDays: number = pledgeLimits.reminderDays,
) {
  return pledges
    .filter((p) => p.days_left >= 0 && p.days_left <= withinDays)
    .sort((a, b) => a.days_left - b.days_left);
}

/**
 * Every offer carries a pledge (D-061, D-062). Never "every purchase supports a
 * shelter": only a redeemed offer does. Flag-gated like everything else here.
 */
export const pledgeIntro =
  "Every offer carries a pledge to a shelter, $1 or more each time it is used. Making the offer is free, and you choose how much to pledge.";
export const giveBackInvitationShort = "Every offer carries a shelter pledge.";

/** Plain words for a refused pledge; the database messages are already plain. */
export function pledgeProblem(error: {
  code?: string;
  hint?: string | null;
  message?: string;
}) {
  if (error.hint === "pledge_required") return pledgeRequired;
  if (error.code === "23514" && error.message) return error.message + ".";
  if (error.code === "42501")
    return "Only an owner or administrator can set the pledge, for a shelter that has agreed to take part.";
  return "We couldn’t save the pledge. Check it, then try again.";
}
