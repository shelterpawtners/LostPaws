/**
 * Reads behind the community landing template. Every read is anon-safe and
 * already public: the program registry, the shelter directory, community
 * offers, participating Pawtners, events and the give-back reads. Each hook
 * returns undefined while loading, "error" on failure and data otherwise.
 */
import { useEffect, useState } from "react";
import type { Database } from "../../../supabase/types/database";
import { businessLogoUrl } from "../../lib/business-logo";
import {
  communityReferences,
  ilikeContains,
  pickCommunityShelter,
  shelterHasJoined,
  upcomingCommunityEvents,
  type CommunityReference,
  type ShelterListing,
} from "../../lib/communities";
import type { PublicEvent } from "../../lib/events";
import { givingCommitmentsEnabled } from "../../lib/giveback";
import type { PublicStructuredOffer } from "../../lib/marketplace-offers";
import { supabase } from "../../lib/supabase";

export type CommunityProgram =
  Database["public"]["Functions"]["public_community_programs"]["Returns"][number];
export type CommunityParticipant =
  Database["public"]["Functions"]["public_community_participants"]["Returns"][number];

export type Loaded<T> = T | undefined | "error";

/** One async read with retry. `run` returns the data or throws. */
function useRead<T>(
  key: string | null,
  run: () => Promise<T>,
): [Loaded<T>, () => void] {
  const [state, setState] = useState<{ key: string | null; value: Loaded<T> }>({
    key: null,
    value: undefined,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (key === null) return;
    let current = true;
    run().then(
      (value) => {
        if (current) setState({ key, value });
      },
      () => {
        if (current) setState({ key, value: "error" });
      },
    );
    return () => {
      current = false;
    };
    // `run` is rebuilt every render; `key` carries its inputs.
  }, [key, attempt]);
  const retry = () => {
    setState({ key: null, value: undefined });
    setAttempt((n) => n + 1);
  };
  return [state.key === key ? state.value : undefined, retry];
}

export type CommunityIdentity = {
  slug: string;
  name: string;
  city: string;
  state: string;
  summary: string | null;
  program: CommunityProgram | null;
  reference: CommunityReference | null;
  /** The program read failed; the page shows the reference entry and a retry. */
  programFailed: boolean;
};

/**
 * The program row when it is switched on, otherwise the reference entry. A
 * slug with neither is unknown (null).
 */
export function useCommunity(slug: string) {
  return useRead<CommunityIdentity | null>(`community:${slug}`, async () => {
    const reference = communityReferences[slug] ?? null;
    let program: CommunityProgram | null = null;
    let programFailed = false;
    if (supabase) {
      const { data, error } = await supabase.rpc("public_community_programs", {
        p_slug: slug,
      });
      if (error && !reference) throw error;
      programFailed = Boolean(error);
      program = data?.[0] ?? null;
    }
    if (!program && !reference) return null;
    return {
      slug,
      name: program?.name ?? reference!.name,
      city: program?.city ?? reference!.city,
      state: program?.state_province ?? reference!.state,
      summary: program?.summary ?? null,
      program,
      reference,
      programFailed,
    };
  });
}

export type CommunityShelter = {
  listing: ShelterListing;
  logoSrc?: string;
};

/** The featured shelter for the city, and its logo once it has joined. */
export function useCommunityShelter(community: CommunityIdentity | null) {
  const key = community ? `shelter:${community.city}:${community.state}` : null;
  return useRead<CommunityShelter | null>(key, async () => {
    if (!supabase || !community) return null;
    const { data, error } = await supabase.rpc("public_directory_listings", {
      p_city: community.city,
      p_organization_types: ["shelter"],
      p_limit: 25,
    });
    if (error) throw error;
    const listing = pickCommunityShelter(
      ((data ?? []) as ShelterListing[]).filter(
        (row) =>
          !row.state_province ||
          row.state_province.toUpperCase() === community.state.toUpperCase(),
      ),
      {
        city: community.city,
        shelterName: community.reference?.shelterName,
      },
    );
    if (!listing) return null;
    let logoSrc: string | undefined;
    if (shelterHasJoined(listing)) {
      const profile = await supabase
        .rpc("public_partner_profile_details", {
          p_organization_id: listing.organization_id!,
        })
        .maybeSingle();
      const path = (profile.data as { logo_path?: string | null } | null)
        ?.logo_path;
      logoSrc = businessLogoUrl(path) || undefined;
    }
    return { listing, logoSrc };
  });
}

/** ShelterCARD offers published to this community's program. */
export function useCommunityOffers(programId: string | null | undefined) {
  return useRead<PublicStructuredOffer[]>(
    programId ? `offers:${programId}` : null,
    async () => {
      if (!supabase || !programId) return [];
      const { data, error } = await supabase.rpc("public_structured_offers", {
        p_community_id: programId,
      });
      if (error) throw error;
      return (data ?? []) as PublicStructuredOffer[];
    },
  );
}

/** Businesses taking part in the program (registered Pawtners). */
export function useCommunityParticipants(programId: string | null | undefined) {
  return useRead<CommunityParticipant[]>(
    programId ? `participants:${programId}` : null,
    async () => {
      if (!supabase || !programId) return [];
      const { data, error } = await supabase.rpc(
        "public_community_participants",
        { p_program_id: programId },
      );
      if (error) throw error;
      return data ?? [];
    },
  );
}

const eventColumns =
  "id,organization_id,audience,category,title,summary,details,service_area,is_online,starts_at,ends_at,status,published_at,image_path";

/** Published, upcoming events whose area names this city. */
export function useCommunityEvents(city: string | null) {
  return useRead<PublicEvent[]>(city ? `events:${city}` : null, async () => {
    if (!supabase || !city) return [];
    const { data, error } = await supabase
      .from("events")
      .select(eventColumns)
      .eq("status", "active")
      .not("published_at", "is", null)
      .ilike("service_area", ilikeContains(city))
      .order("starts_at", { ascending: true, nullsFirst: false })
      .limit(24);
    if (error) throw error;
    return upcomingCommunityEvents((data ?? []) as PublicEvent[], city);
  });
}

/**
 * Of these offers, the ones whose live give-back goes to this shelter. One
 * batched read narrows the list, then one read per giving offer names its
 * recipient. Null while give-back is switched off ("Donations coming soon").
 */
export function useShelterGiveBackOffers(
  offers: readonly PublicStructuredOffer[] | undefined,
  listingId: string | null | undefined,
) {
  const ids = (offers ?? []).map((offer) => offer.offer_id).sort();
  const key =
    givingCommitmentsEnabled && offers && listingId
      ? `giveback:${listingId}:${ids.join(",")}`
      : null;
  const [value, retry] = useRead<string[]>(key, async () => {
    if (!supabase || !ids.length) return [];
    const giving = await supabase.rpc("public_giving_back_offer_ids", {
      p_offer_ids: ids,
    });
    if (giving.error) throw giving.error;
    const givingIds = ((giving.data ?? []) as { offer_id: string }[]).map(
      (row) => row.offer_id,
    );
    const matches = await Promise.all(
      givingIds.map(async (offerId) => {
        const { data, error } = await supabase!.rpc("public_offer_giveback", {
          p_offer_id: offerId,
        });
        if (error) throw error;
        const facts = (data ?? []) as {
          recipient_listing_id?: string | null;
        }[];
        return facts[0]?.recipient_listing_id === listingId ? offerId : null;
      }),
    );
    return matches.filter((id): id is string => id !== null);
  });
  return givingCommitmentsEnabled ? ([value, retry] as const) : null;
}
