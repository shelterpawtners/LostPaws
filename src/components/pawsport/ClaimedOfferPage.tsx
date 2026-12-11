/**
 * /pets/:petId/offers/:claimCode (issue 558, P4): the claimed offer behind
 * one PawsPort stamp. pawsport_view decides access (the pet's active
 * Guardians; anyone else gets 42501) and maps the stamp's claim code to the
 * caller's own claim; pawsport_offer_history supplies it exactly as claimed.
 * The redemption code is stored only as a digest, so it is never shown here.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { LoadingState } from "../LoadingState";
import { ClaimCard, type PawsPortClaim } from "../PawsPortClaims";
import "../guardian-forms.css";

type Load =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "error" }
  | { state: "ready"; claim: PawsPortClaim; petName: string };

type ViewClaim = { claim_id?: string; claim_code?: string };

export function ClaimedOfferPage() {
  const { petId = "", claimCode = "" } = useParams();
  const code = claimCode.toUpperCase();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setLoad({ state: "loading" });
    const db = supabase;
    if (!db) {
      setLoad({ state: "error" });
      return;
    }
    void (async () => {
      const view = await db.rpc("pawsport_view", { p_pet_id: petId });
      if (!current) return;
      if (view.error) {
        const denied = ["42501", "22P02"].includes(view.error.code ?? "");
        setLoad({ state: denied ? "missing" : "error" });
        return;
      }
      const v = (view.data ?? {}) as {
        identity?: { name?: string };
        offers?: { claims?: ViewClaim[] };
      };
      const claimId = v.offers?.claims?.find(
        (c) => c.claim_code === code,
      )?.claim_id;
      if (!claimId) {
        setLoad({ state: "missing" });
        return;
      }
      const history = await db.rpc("pawsport_offer_history", {
        p_pet_id: petId,
        p_limit: 100,
      });
      if (!current) return;
      const claims = (history.data ?? []) as PawsPortClaim[];
      const claim = claims.find((c) => c.claim_id === claimId);
      if (history.error) setLoad({ state: "error" });
      else if (!claim) setLoad({ state: "missing" });
      else
        setLoad({
          state: "ready",
          claim,
          petName: v.identity?.name ?? "your pet",
        });
    })();
    return () => {
      current = false;
    };
  }, [petId, code, attempt]);

  const back = <Link to={`/pets/${petId}/pawsport`}>Back to the PawsPort</Link>;
  if (load.state === "loading")
    return <LoadingState>Opening the claimed offer…</LoadingState>;
  if (load.state !== "ready")
    return (
      <section className="section shell narrow">
        {back}
        <h1>
          {load.state === "missing"
            ? "This claimed offer isn’t available"
            : "The claimed offer didn’t load"}
        </h1>
        <p>
          {load.state === "missing"
            ? "Only the Guardian who claimed an offer can open it, from that pet’s PawsPort."
            : "Check your connection and try again."}
        </p>
        {load.state === "error" && (
          <p>
            <Button
              variant="secondary"
              onClick={() => setAttempt((a) => a + 1)}
            >
              Try again
            </Button>
          </p>
        )}
      </section>
    );

  const { claim, petName } = load;
  return (
    <section
      className="section shell narrow petDetail pawsPort"
      aria-labelledby="pp-claim-title"
    >
      {back}
      <h1 id="pp-claim-title">{petName}’s claimed offer</h1>
      <p className="pawsPortClaimNote">
        Stamp <strong>{code}</strong>
      </p>
      <ClaimCard claim={claim} open />
      <p className="pawsPortClaimNote">
        {claim.display_state === "claimed"
          ? "To use it, show the business the redemption code you saw when you claimed it, and follow the redemption instructions above. The business confirms it in ShelterPawtners."
          : "This stamp stays in the PawsPort as a record of the offer."}
      </p>
    </section>
  );
}
