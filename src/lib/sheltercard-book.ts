/**
 * Offer Rewards Book v1 (issue 610, packet BK-1): the pure ordering and slot
 * rules for the book's booklet, Featured story and Sponsored boxes.
 *
 * The book is a read-only view of the same live offers as /marketplace
 * (`public_structured_offers`); nothing here writes or stores anything.
 * Tailoring is species-only and keyword-based, because offers carry no
 * species field yet. Values are never compared across benefit kinds:
 * "20% off" and "$15 off" have no honest common unit.
 */
import type { PublicBenefit } from "./structured-offer";

/** The offer fields the book reads (a subset of `public_structured_offers`). */
export type BookOffer = {
  offer_id: string;
  market_side?: string | null;
  organization_id: string;
  business_name: string;
  title: string;
  summary: string | null;
  scope_item_names: string[] | null;
  scope_group_name?: string | null;
  image_path?: string | null;
  standard_benefit: unknown;
  certified_benefit: unknown;
  reward_form?: string | null;
  starts_at?: string | null;
  ends_at: string | null;
  open_ended?: boolean | null;
  published_at: string | null;
  per_guardian_limit: number | null;
  per_pet_limit: number | null;
};

/** An owner-approved paid placement for one edition month. */
export type Placement = {
  /** Edition month, yyyy-mm, America/Detroit. */
  month: string;
  offerId: string;
  /** Where the owner approved this placement (issue comment link). */
  approval: string;
};

export const SPONSORED_LIMIT = 2;
export const EDITION_TIME_ZONE = "America/Detroit";

const KIND_ORDER = [
  "percent_off",
  "amount_off",
  "buy_x_get_y",
  "free_item",
] as const;
type Kind = (typeof KIND_ORDER)[number];

const SPECIES_WORDS: Record<string, RegExp> = {
  dog: /\b(dogs?|pupp(?:y|ies)|pups?|canines?)\b/i,
  cat: /\b(cats?|kittens?|kitty|kitties|felines?)\b/i,
};

const CATEGORY_WORDS = {
  services:
    /\b(groom\w*|baths?|spa|nails?|vets?|veterinar\w*|exams?|clinic|dental|vaccin\w*|train\w*|class(?:es)?|lessons?|board\w*|daycare|sitt\w*|walk\w*|photo\w*)\b/i,
  supplies:
    /\b(foods?|treats?|kibble|chews?|toys?|suppl(?:y|ies)|litter|beds?|collars?|leash(?:es)?|harness(?:es)?|bowls?|bags?|cups?)\b/i,
};
export type BookFilter = "pet" | "services" | "supplies" | "all";

/** "dog" or "cat" for species the book can tailor to, else undefined. */
export function speciesKey(species: string | undefined | null) {
  const s = species?.trim().toLowerCase();
  return s && Object.hasOwn(SPECIES_WORDS, s) ? s : undefined;
}

function offerText(offer: BookOffer) {
  return [
    offer.title,
    offer.summary ?? "",
    offer.scope_group_name ?? "",
    ...(offer.scope_item_names ?? []),
  ].join(" ");
}

/**
 * 0: names the pet's species. 1: names no species. 2: names only another
 * species (shown last, never hidden). Without a species everything is 1.
 */
export function speciesFit(offer: BookOffer, species: string | undefined) {
  const key = speciesKey(species);
  if (!key) return 1;
  const text = offerText(offer);
  if (SPECIES_WORDS[key].test(text)) return 0;
  return Object.entries(SPECIES_WORDS).some(
    ([other, words]) => other !== key && words.test(text),
  )
    ? 2
    : 1;
}

export function matchesFilter(
  offer: BookOffer,
  filter: BookFilter,
  species?: string,
) {
  if (filter === "all") return true;
  if (filter === "pet") return speciesFit(offer, species) === 0;
  return CATEGORY_WORDS[filter].test(offerText(offer));
}

function benefit(value: unknown): PublicBenefit | null {
  if (!value || typeof value !== "object" || !("kind" in value)) return null;
  return KIND_ORDER.includes((value as PublicBenefit).kind as Kind)
    ? (value as PublicBenefit)
    : null;
}

/** A published reward's kind, or null when there is none. */
export function benefitKind(value: unknown): Kind | null {
  return (benefit(value)?.kind as Kind) ?? null;
}

/**
 * Booklet rule for two rewards: kind order first, then the bigger one within
 * a kind. Rewards of different kinds are never compared by amount.
 */
export function compareBenefits(a: unknown, b: unknown) {
  const rank = (value: unknown) => {
    const kind = benefitKind(value);
    return kind ? KIND_ORDER.indexOf(kind) : KIND_ORDER.length;
  };
  return rank(a) - rank(b) || benefitSize(b) - benefitSize(a);
}

/** The Guardian (certified) reward's kind, or null when there is none. */
export function guardianKind(offer: BookOffer): Kind | null {
  return benefitKind(offer.certified_benefit);
}

/** Size of the Guardian reward within its own kind; bigger is better. */
export function guardianValue(offer: BookOffer) {
  return benefitSize(offer.certified_benefit);
}

function benefitSize(value: unknown) {
  const b = benefit(value);
  if (!b) return 0;
  switch (b.kind) {
    case "percent_off":
      return b.percent_bps ?? 0;
    case "amount_off":
      return b.amount_minor ?? 0;
    case "buy_x_get_y":
      return b.buy_quantity
        ? ((b.reward_quantity ?? 0) * (b.get_discount_bps ?? 0)) /
            b.buy_quantity
        : 0;
    case "free_item":
      return b.reward_quantity ?? 0;
    default:
      return 0;
  }
}

const time = (iso: string | null | undefined, fallback: number) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? fallback : t;
};

/** Offers the book can show: those with a Guardian (certified) reward. */
export function bookOffers<T extends BookOffer>(offers: T[]) {
  return offers.filter((offer) => guardianKind(offer) !== null);
}

/**
 * Booklet order: species fit (pet books only), then benefit kind, then the
 * bigger Guardian reward as set by the business, then ending soonest, then
 * newest, then offer id. Sponsored placements never change this order.
 */
export function rankOffers<T extends BookOffer>(
  offers: T[],
  species?: string,
): T[] {
  return bookOffers(offers).sort(
    (a, b) =>
      speciesFit(a, species) - speciesFit(b, species) ||
      KIND_ORDER.indexOf(guardianKind(a)!) -
        KIND_ORDER.indexOf(guardianKind(b)!) ||
      guardianValue(b) - guardianValue(a) ||
      time(a.open_ended ? null : a.ends_at, Infinity) -
        time(b.open_ended ? null : b.ends_at, Infinity) ||
      time(b.published_at, 0) - time(a.published_at, 0) ||
      (a.offer_id < b.offer_id ? -1 : a.offer_id > b.offer_id ? 1 : 0),
  );
}

/** The edition month (yyyy-mm) of a moment, on the Detroit calendar. */
export function editionMonth(at: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: EDITION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}`;
}

/** "December 2026" for an edition month. */
export function editionLabel(month: string) {
  const [year, mm] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, mm - 1, 15)));
}

export type BookSlots<T extends BookOffer> = {
  /** Every book offer in booklet order (Sponsored ones included, unmoved). */
  booklet: T[];
  /** Rank 1 among offers not sponsored this month; null when none. */
  featured: T | null;
  /** 0–2 owner-approved paid placements for this month, live offers only. */
  sponsored: T[];
};

export function bookSlots<T extends BookOffer>(
  offers: T[],
  {
    species,
    placements = [],
    month = editionMonth(),
  }: { species?: string; placements?: Placement[]; month?: string } = {},
): BookSlots<T> {
  const booklet = rankOffers(offers, species);
  const byId = new Map(booklet.map((offer) => [offer.offer_id, offer]));
  const sponsoredIds = [
    ...new Set(
      placements
        .filter((p) => p.month === month && byId.has(p.offerId))
        .map((p) => p.offerId),
    ),
  ].slice(0, SPONSORED_LIMIT);
  const sponsored = sponsoredIds.map((id) => byId.get(id)!);
  const featured =
    booklet.find((offer) => !sponsoredIds.includes(offer.offer_id)) ?? null;
  return { booklet, featured, sponsored };
}

/**
 * Businesses whose every offer in this book was first published in this
 * edition month: "New Pawtners this month". Sorted by name.
 */
export function newPawtners(offers: BookOffer[], month = editionMonth()) {
  const firsts = new Map<string, { name: string; first: number }>();
  for (const offer of offers) {
    const at = time(offer.published_at, NaN);
    if (Number.isNaN(at)) continue;
    const seen = firsts.get(offer.organization_id);
    if (!seen || at < seen.first)
      firsts.set(offer.organization_id, {
        name: offer.business_name,
        first: at,
      });
  }
  return [...firsts.values()]
    .filter(({ first }) => editionMonth(new Date(first)) === month)
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b));
}

/** "Dog offers first" for tailorable species, else undefined. */
export function speciesNote(species: string | undefined) {
  const key = speciesKey(species);
  return key ? `${key === "dog" ? "Dog" : "Cat"} offers first` : undefined;
}
