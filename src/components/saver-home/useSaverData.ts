import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { SaverClaim } from "../../lib/saver-home";
import { supabase as db } from "../../lib/supabase";
import { useLifecycleRead } from "../passport-lifecycle/useLifecycleRead";

export type SaverPet = {
  id: string;
  name: string;
  species: string;
  breed: string | null;
  adopted_self_reported: boolean | null;
  record_status?: string;
  pet_adoption_records?: { record_status: string }[];
  adoption_verification_requests?: { status: string; created_at: string }[];
};

export const isCertified = (pet: SaverPet) =>
  !!pet.pet_adoption_records?.some(
    ({ record_status }) => record_status === "verified",
  );

export function shelterHasReplied(pet: SaverPet) {
  if (
    pet.pet_adoption_records?.some(
      ({ record_status }) => record_status === "revoked",
    )
  )
    return false;
  const requests = pet.adoption_verification_requests ?? [];
  const latest = requests.length
    ? requests.reduce((current, request) =>
        request.created_at > current.created_at ? request : current,
      )
    : undefined;
  return latest?.status === "confirmed";
}

type PetPhoto = {
  pet_id: string;
  storage_bucket: string | null;
  storage_path: string | null;
  external_url: string | null;
};

/** The Guardian's current pets, with each pet's own main photo. */
export function useSaverPets(session: Session | null) {
  const userId = session?.user.id;
  const [pets, setPets] = useState<SaverPet[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!db || !userId) return;
    const client = db;
    let current = true;
    setLoading(true);
    void (async () => {
      const { data, error: failure } = await client
        .from("guardianships")
        .select(
          "pets(id,name,species,breed,adopted_self_reported,record_status,pet_adoption_records(record_status),adoption_verification_requests(status,created_at))",
        )
        .eq("guardian_id", userId)
        .eq("status", "active")
        .is("ended_at", null);
      if (!current) return;
      setLoading(false);
      if (failure) return setError(failure.message);
      setError("");
      const rows = (data || []).flatMap((row) => {
        const pet = row.pets as SaverPet | SaverPet[] | null;
        return (Array.isArray(pet) ? pet : pet ? [pet] : []).filter(
          // Archived and withdrawn records leave the dashboard (issue 252 E3);
          // the pet page still opens them so a primary can restore.
          ({ record_status }) =>
            record_status !== "archived" && record_status !== "withdrawn",
        );
      });
      setPets(rows);
      if (!rows.length) return;

      // Photos are optional: a failed read leaves the drawn placeholder.
      const { data: media } = await client
        .from("pet_media")
        .select("pet_id,storage_bucket,storage_path,external_url")
        .in(
          "pet_id",
          rows.map((pet) => pet.id),
        )
        .eq("is_primary", true)
        .eq("media_context", "passport")
        .eq("media_type", "image")
        .eq("status", "active");
      const found = await Promise.all(
        ((media || []) as PetPhoto[]).map(async (item) => {
          if (!item.storage_bucket || !item.storage_path)
            return [item.pet_id, item.external_url || ""] as const;
          const { data: signed } = await client.storage
            .from(item.storage_bucket)
            .createSignedUrl(item.storage_path, 3600);
          return [item.pet_id, signed?.signedUrl || ""] as const;
        }),
      );
      if (current) setPhotos(Object.fromEntries(found));
    })();
    return () => {
      current = false;
    };
  }, [userId]);

  return { pets, photos, loading, error };
}

const pageSize = 100;

/** Every claim this Guardian made, so the counts on the page are complete. */
export function useSaverClaims(session: Session | null) {
  const userId = session?.user.id;
  const read = useCallback(async () => {
    if (!db || !userId) throw new Error("Offers unavailable");
    const claims: SaverClaim[] = [];
    for (;;) {
      const last = claims.at(-1);
      const { data, error } = await db.rpc("pawsport_offer_history", {
        p_limit: pageSize,
        ...(last && {
          p_before: last.claimed_at,
          p_before_claim_id: last.claim_id,
        }),
      });
      if (error) throw error;
      claims.push(...((data || []) as SaverClaim[]));
      if (!data || data.length < pageSize) return claims;
    }
  }, [userId]);
  return useLifecycleRead(read);
}
