import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export type CityOfferIds = Set<string> | undefined | "error";

/**
 * The offers of businesses with a confirmed address in a city, for the
 * Marketplace's city filter. Without a city there is nothing to load.
 */
export function useCityOfferIds(city: string | null, region: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; ids: CityOfferIds }>();
  const wanted = city && region ? { city, region } : null;
  const key = JSON.stringify([city, region, attempt]);
  useEffect(() => {
    if (!supabase || !city || !region) return;
    let current = true;
    const done = (ids: CityOfferIds) => current && setResult({ key, ids });
    void Promise.resolve(
      supabase.rpc("public_city_offer_ids", { p_city: city, p_state: region }),
    ).then(
      ({ data, error }) =>
        done(
          error
            ? "error"
            : new Set(
                (data ?? []).map((row: { offer_id: string }) => row.offer_id),
              ),
        ),
      () => done("error"),
    );
    return () => {
      current = false;
    };
  }, [key, city, region]);
  return {
    place: wanted,
    ids: wanted && result?.key === key ? result.ids : undefined,
    retry: () => setAttempt((count) => count + 1),
  };
}
