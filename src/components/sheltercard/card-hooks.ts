/**
 * What the card needs beyond the pet record, shared by the card page and the
 * Offer Rewards Book, whose covers are the card itself.
 */
import { useEffect, useState } from "react";
import { loadCardShelterPage } from "../../lib/card-shelter-page";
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
