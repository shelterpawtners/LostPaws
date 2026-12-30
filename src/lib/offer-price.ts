import { useEffect, useState } from "react";
import type { PublicBenefit } from "./structured-offer";
import { supabase } from "./supabase";

/** Per redemption, in USD minor units (D-055, D-056). */
export const minimumPledgeMinor = 100;
export const platformFeeMinor = 100;
export const maximumPriceMinor = 100_000_000;

export function priceText(minor: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(minor / 100);
}

/** A price covering more than one item or service is a typical purchase. */
export function isExamplePrice(
  scopeKind: string | null | undefined,
  itemCount: number,
  benefitKind: string | null | undefined,
) {
  return (
    benefitKind !== "free_item" && !(scopeKind === "items" && itemCount === 1)
  );
}

export type Deal = {
  /** How many the price is for; more than one for free items and bundles. */
  quantity: number;
  standard: number;
  pays: number;
  saves: number;
};

/** What one use of a reward costs, from the business's own standard price. */
export function deal(
  price: number,
  benefit: PublicBenefit | null | undefined,
): Deal | null {
  if (!benefit) return null;
  let quantity = 1;
  let saves: number;
  if (benefit.kind === "percent_off" && benefit.percent_bps !== null) {
    saves = Math.round((price * benefit.percent_bps) / 10_000);
  } else if (benefit.kind === "amount_off" && benefit.amount_minor !== null) {
    saves = benefit.amount_minor;
  } else if (benefit.kind === "free_item" && benefit.reward_quantity) {
    quantity = benefit.reward_quantity;
    saves = price * quantity;
  } else if (
    benefit.kind === "buy_x_get_y" &&
    benefit.buy_quantity &&
    benefit.reward_quantity &&
    benefit.get_discount_bps !== null
  ) {
    quantity = benefit.buy_quantity + benefit.reward_quantity;
    saves = Math.round(
      (price * benefit.reward_quantity * benefit.get_discount_bps) / 10_000,
    );
  } else return null;
  const standard = price * quantity;
  saves = Math.min(saves, standard);
  return { quantity, standard, saves, pays: standard - saves };
}

export type OfferPrice = { price: number; example: boolean };

const batch = 200;
const noPrices: ReadonlyMap<string, OfferPrice> = new Map();

/** Standard prices by offer, in one read. Offers without one are left out. */
export function useOfferPrices(offerIds: readonly string[]) {
  const [found, setFound] = useState(noPrices);
  const key = [...new Set(offerIds)].sort().join(",");
  useEffect(() => {
    setFound(noPrices);
    if (!supabase || !key) return;
    const db = supabase;
    let current = true;
    const ids = key.split(",");
    const batches = Array.from(
      { length: Math.ceil(ids.length / batch) },
      (_, index) => ids.slice(index * batch, (index + 1) * batch),
    );
    void Promise.all(
      batches.map((p_offer_ids) =>
        db.rpc("offer_standard_prices", { p_offer_ids }),
      ),
    ).then(
      (results) => {
        if (!current) return;
        const next = new Map<string, OfferPrice>();
        for (const { data, error } of results)
          if (!error && Array.isArray(data))
            for (const row of data)
              next.set(row.offer_id, {
                price: Number(row.standard_price_minor),
                example: row.is_example,
              });
        setFound(next);
      },
      () => {
        // A failed read only leaves the price lines out.
      },
    );
    return () => {
      current = false;
    };
  }, [key]);
  return found;
}
