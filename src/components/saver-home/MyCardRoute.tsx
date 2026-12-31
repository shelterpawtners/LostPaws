import type { Session } from "@supabase/supabase-js";
import { Navigate } from "react-router-dom";
import { LoadingState } from "../LoadingState";
import { isCertified, useSaverPets } from "./useSaverData";

/** The phone bar's "My card": one tap to the ShelterCARD when it is clear which. */
export function MyCardRoute({ session }: { session: Session | null }) {
  const { pets, loading, error } = useSaverPets(session);
  if (loading) return <LoadingState>Opening your ShelterCARD…</LoadingState>;
  const certified = pets.filter(isCertified);
  const only =
    certified.length === 1
      ? certified[0]
      : pets.length === 1
        ? pets[0]
        : undefined;
  return (
    <Navigate
      replace
      to={only && !error ? `/pets/${only.id}/card` : "/dashboard#guardian-pets"}
    />
  );
}
