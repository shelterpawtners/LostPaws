import { describe, expect, it } from "vitest";
import {
  bookSlots,
  editionLabel,
  editionMonth,
  matchesFilter,
  newPawtners,
  rankOffers,
  speciesFit,
  type BookOffer,
} from "./sheltercard-book";

let n = 0;
function offer(
  certified: Record<string, unknown> | null,
  extra: Partial<BookOffer> = {},
): BookOffer {
  n += 1;
  return {
    offer_id: `o${String(n).padStart(2, "0")}`,
    organization_id: `org${n}`,
    business_name: `Business ${n}`,
    title: "Offer",
    summary: null,
    scope_item_names: [],
    standard_benefit: null,
    certified_benefit: certified,
    ends_at: null,
    published_at: "2026-11-01T12:00:00Z",
    per_guardian_limit: null,
    per_pet_limit: null,
    ...extra,
  };
}
const pct = (bps: number) => ({ kind: "percent_off", percent_bps: bps });
const amt = (minor: number) => ({
  kind: "amount_off",
  amount_minor: minor,
  currency_code: "USD",
});
const ids = (list: BookOffer[]) => list.map((o) => o.offer_id);

describe("Offer Rewards Book ranking", () => {
  it("orders by benefit kind, never across kinds by value", () => {
    const free = offer({ kind: "free_item", reward_quantity: 5 });
    const bxgy = offer({
      kind: "buy_x_get_y",
      buy_quantity: 2,
      reward_quantity: 1,
      get_discount_bps: 10000,
    });
    const dollars = offer(amt(50000));
    const percent = offer(pct(500));
    expect(ids(rankOffers([free, bxgy, dollars, percent]))).toEqual(
      ids([percent, dollars, bxgy, free]),
    );
  });

  it("puts the bigger Guardian reward first within a kind", () => {
    const small = offer(pct(1000));
    const big = offer(pct(2500));
    const five = offer(amt(500));
    const fifteen = offer(amt(1500));
    const half = offer({
      kind: "buy_x_get_y",
      buy_quantity: 1,
      reward_quantity: 1,
      get_discount_bps: 5000,
    });
    const free = offer({
      kind: "buy_x_get_y",
      buy_quantity: 2,
      reward_quantity: 1,
      get_discount_bps: 10000,
    });
    expect(ids(rankOffers([small, five, half, big, fifteen, free]))).toEqual(
      ids([big, small, fifteen, five, half, free]),
    );
  });

  it("breaks ties by ending soonest, then newest, then offer id", () => {
    const open = offer(pct(1000), { open_ended: true });
    const late = offer(pct(1000), { ends_at: "2027-01-31T00:00:00Z" });
    const soon = offer(pct(1000), { ends_at: "2026-12-31T00:00:00Z" });
    const newer = offer(pct(1000), { published_at: "2026-12-10T00:00:00Z" });
    const older = offer(pct(1000), { published_at: "2026-10-10T00:00:00Z" });
    const twinA = offer(pct(1000), { offer_id: "zz-a" });
    const twinB = offer(pct(1000), { offer_id: "zz-b" });
    expect(
      ids(rankOffers([twinB, older, open, late, newer, twinA, soon])),
      // No end date sorts after every end date; `open` then ties the twins on
      // publish date and wins on offer id.
    ).toEqual(ids([soon, late, newer, open, twinA, twinB, older]));
  });

  it("puts the pet's species first and other species last, never hidden", () => {
    const cat = offer(pct(5000), { title: "Kitten wellness exam" });
    const plain = offer(pct(3000), { title: "Any pet bath" });
    const dog = offer(pct(1000), { scope_item_names: ["Puppy class"] });
    expect(ids(rankOffers([cat, plain, dog], "Dog"))).toEqual(
      ids([dog, plain, cat]),
    );
    expect(speciesFit(dog, "Dog")).toBe(0);
    expect(speciesFit(cat, "Dog")).toBe(2);
    // The public book skips the species step entirely.
    expect(ids(rankOffers([cat, plain, dog]))).toEqual(ids([cat, plain, dog]));
    // Species the book can't tailor to change nothing.
    expect(ids(rankOffers([dog, cat], "Rabbit"))).toEqual(ids([cat, dog]));
  });

  it("leaves out offers with no Guardian reward", () => {
    const none = offer(null);
    const broken = offer({ kind: "mystery" });
    const real = offer(pct(1000));
    expect(ids(rankOffers([none, broken, real]))).toEqual(ids([real]));
  });

  it("filters by keyword without hiding anything from All", () => {
    const groom = offer(pct(1000), { title: "Full groom" });
    const food = offer(pct(1000), { title: "Dog food bag" });
    expect(matchesFilter(groom, "services")).toBe(true);
    expect(matchesFilter(groom, "supplies")).toBe(false);
    expect(matchesFilter(food, "supplies")).toBe(true);
    expect(matchesFilter(food, "pet", "Dog")).toBe(true);
    expect(matchesFilter(groom, "pet", "Dog")).toBe(false);
    expect(matchesFilter(groom, "all")).toBe(true);
  });
});

describe("Offer Rewards Book slots", () => {
  const month = "2026-12";

  it("Featured is rank 1 and excludes this month's Sponsored offers", () => {
    const top = offer(pct(4000));
    const second = offer(pct(2000));
    const third = offer(pct(1000));
    const all = [third, second, top];
    expect(bookSlots(all, { month }).featured).toBe(top);
    const placements = [{ month, offerId: top.offer_id, approval: "#610" }];
    const slots = bookSlots(all, { month, placements });
    expect(slots.featured).toBe(second);
    expect(ids(slots.sponsored)).toEqual([top.offer_id]);
  });

  it("Sponsored never changes the booklet order", () => {
    const a = offer(pct(3000));
    const b = offer(pct(2000));
    const c = offer(pct(1000));
    const plain = bookSlots([c, b, a], { month });
    const paid = bookSlots([c, b, a], {
      month,
      placements: [{ month, offerId: c.offer_id, approval: "#610" }],
    });
    expect(ids(paid.booklet)).toEqual(ids(plain.booklet));
    expect(ids(paid.booklet)).toEqual(ids([a, b, c]));
  });

  it("shows at most two live placements for this month only", () => {
    const list = [offer(pct(4000)), offer(pct(3000)), offer(pct(2000))];
    const placements = [
      ...list.map((o) => ({ month, offerId: o.offer_id, approval: "#610" })),
      { month: "2026-11", offerId: list[0].offer_id, approval: "#610" },
      { month, offerId: "paused-offer", approval: "#610" },
    ];
    expect(bookSlots(list, { month, placements }).sponsored).toHaveLength(2);
    expect(
      bookSlots(list, {
        month: "2027-01",
        placements: placements.slice(3, 4),
      }).sponsored,
    ).toEqual([]);
  });

  it("an empty month has no Featured and no Sponsored", () => {
    const slots = bookSlots([], {
      month,
      placements: [{ month, offerId: "x", approval: "#610" }],
    });
    expect(slots).toEqual({ booklet: [], featured: null, sponsored: [] });
  });
});

describe("Offer Rewards Book edition", () => {
  it("uses the Detroit calendar month", () => {
    // 03:00 UTC on 1 January is still 31 December in Detroit.
    expect(editionMonth(new Date("2027-01-01T03:00:00Z"))).toBe("2026-12");
    expect(editionMonth(new Date("2027-01-01T06:00:00Z"))).toBe("2027-01");
    expect(editionLabel("2026-12")).toBe("December 2026");
  });

  it("lists businesses whose first offer arrived this month", () => {
    const fresh = offer(pct(1000), {
      organization_id: "new",
      business_name: "New Co",
      published_at: "2026-12-05T12:00:00Z",
    });
    const veteranNew = offer(pct(1000), {
      organization_id: "old",
      published_at: "2026-12-05T12:00:00Z",
    });
    const veteranOld = offer(pct(1000), {
      organization_id: "old",
      published_at: "2026-10-05T12:00:00Z",
    });
    expect(newPawtners([fresh, veteranNew, veteranOld], "2026-12")).toEqual([
      "New Co",
    ]);
  });
});
