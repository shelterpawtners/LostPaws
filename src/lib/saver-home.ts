import type { Database } from "../../supabase/types/database";

/** One claimed offer, as `pawsport_offer_history` returns it. Dates and the
 * pet are null in practice when they do not apply. */
export type SaverClaim = Pick<
  Database["public"]["Functions"]["pawsport_offer_history"]["Returns"][number],
  | "claim_id"
  | "offer_id"
  | "offer_title"
  | "business_name"
  | "attribution"
  | "display_state"
  | "claimed_at"
> & {
  business_logo_path: string | null;
  pet_id: string | null;
  pet_name: string | null;
  redeemed_at: string | null;
  available_until: string | null;
};

export const saverTabs = [
  "overview",
  "offers",
  "pets",
  "savings",
  "account",
  "other",
] as const;
export type SaverTab = (typeof saverTabs)[number];

/** `?tab=` wins; the older `#guardian-pets` link still opens Pets. */
export function saverTab(search: string, hash: string): SaverTab {
  const asked = new URLSearchParams(search).get("tab");
  const tab = saverTabs.find((name) => name === asked);
  if (tab) return tab;
  return hash === "#guardian-pets" ? "pets" : "overview";
}

export function saverTabPath(tab: SaverTab, petId?: string) {
  if (tab === "overview") return "/dashboard";
  return `/dashboard?tab=${tab}${petId ? `&pet=${encodeURIComponent(petId)}` : ""}`;
}

export const isForPet = (claim: SaverClaim) => claim.attribution === "pet";

const day = 24 * 60 * 60 * 1000;

/** Whole days until the claim closes, or null when it has no end date. */
export function daysLeft(claim: SaverClaim, now: Date) {
  if (!claim.available_until) return null;
  return Math.max(
    0,
    Math.ceil((Date.parse(claim.available_until) - now.getTime()) / day),
  );
}

/** Ready claims with the soonest end date first; open-ended ones last. */
export function readyClaims(claims: SaverClaim[]) {
  const end = (claim: SaverClaim) =>
    claim.available_until ? Date.parse(claim.available_until) : Infinity;
  return claims
    .filter((claim) => claim.display_state === "claimed")
    .sort((a, b) => (end(a) === end(b) ? 0 : end(a) - end(b)));
}

export function endingThisWeek(claims: SaverClaim[], now: Date) {
  return readyClaims(claims).filter((claim) => {
    const left = daysLeft(claim, now);
    return left !== null && left <= 7;
  });
}

/** The day an offer was used. Older claims can lack the redemption date. */
export const usedAt = (claim: SaverClaim) =>
  new Date(claim.redeemed_at ?? claim.claimed_at);

export function usedClaims(claims: SaverClaim[]) {
  return claims
    .filter((claim) => claim.display_state === "redeemed")
    .sort((a, b) => usedAt(b).getTime() - usedAt(a).getTime());
}

const sameMonth = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

export function usedInMonth(claims: SaverClaim[], month: Date) {
  return usedClaims(claims).filter((claim) => sameMonth(usedAt(claim), month));
}

export type MonthCount = { month: Date; pets: number; you: number };

/** Counts only, newest month first. No dollar amounts (OD-003). */
export function usedByMonth(claims: SaverClaim[]): MonthCount[] {
  const months: MonthCount[] = [];
  for (const claim of usedClaims(claims)) {
    const used = usedAt(claim);
    let row = months.at(-1);
    if (!row || !sameMonth(row.month, used)) {
      row = {
        month: new Date(used.getFullYear(), used.getMonth(), 1),
        pets: 0,
        you: 0,
      };
      months.push(row);
    }
    if (isForPet(claim)) row.pets += 1;
    else row.you += 1;
  }
  return months;
}

export function shortDate(value: Date, now: Date) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...(value.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  }).format(value);
}

export function monthName(value: Date, now: Date) {
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    ...(value.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  }).format(value);
}
