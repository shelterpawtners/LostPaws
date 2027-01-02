/**
 * What the card needs beyond the pet record, shared by the card page and the
 * Offer Rewards Book, whose covers are the card itself.
 */
import { useEffect, useState } from "react";
import { loadCardShelterPage } from "../../lib/card-shelter-page";
import { isFoundingAccount } from "../../lib/sheltercard-card";
import { supabase } from "../../lib/supabase";
import { directoryListingPath } from "../DirectoryListingDetail";

/** The signed-in Guardian's full name: profile first, then sign-up details. */
export function useGuardianName() {
  const [name, setName] = useState<string>();
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let current = true;
    void client.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!user || !current) return;
      const fallback =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : undefined;
      const { data: profile } = await client
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();
      if (current) setName(profile?.full_name || fallback);
    });
    return () => {
      current = false;
    };
  }, []);
  return name;
}

/** Whether the signed-in Guardian's account makes them a founding Guardian. */
export function useFoundingGuardian() {
  const [founding, setFounding] = useState(false);
  useEffect(() => {
    if (!supabase) return;
    let current = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (current)
        setFounding(isFoundingAccount(data.session?.user.created_at));
    });
    return () => {
      current = false;
    };
  }, []);
  return founding;
}

/** The address of the shelter's published page, when it has one. */
export function useShelterPagePath(petId: string, code: string | undefined) {
  const [path, setPath] = useState<string>();
  useEffect(() => {
    setPath(undefined);
    if (!code) return;
    let current = true;
    void loadCardShelterPage(petId, code)
      .then((listingId) => {
        if (current && listingId) setPath(directoryListingPath(listingId));
      })
      // The card stands without the link.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [petId, code]);
  return path;
}
