import { useCallback, useEffect, useRef, useState } from "react";
import type { Database } from "../../../supabase/types/database";
import { Badge, Button } from "../../design/ui";
import { benefitDescription } from "../../lib/offer-benefits";
import {
  offerBlocked,
  shelterClaimError,
  shelterClaimState,
} from "../../lib/shelter-offers";
import type { ShelterPet } from "../../lib/shelter-pets";
import { supabase } from "../../lib/supabase";
import { FormStatus } from "../FormStatus";
import { OfferCode } from "../OfferCode";
import { day } from "./shared";

type Functions = Database["public"]["Functions"];
type Offer = Functions["list_shelter_pet_offers"]["Returns"][number];
type Claim = Functions["list_shelter_offer_claims"]["Returns"][number];

/** Offers staff can use for this pet, and the codes the shelter got. */
export function PetOffers({ orgId, pet }: { orgId: string; pet: ShelterPet }) {
  const inCare = !["adopted", "withdrawn"].includes(pet.pet_status);
  const petId = pet.shelter_pet_id;
  // undefined: loading; null: failed.
  const [offers, setOffers] = useState<Offer[] | null>();
  const [claims, setClaims] = useState<Claim[] | null>();
  const [busyId, setBusyId] = useState("");
  const [fresh, setFresh] = useState({ claimId: "", code: "" });
  const [problem, setProblem] = useState({ offerId: "", text: "" });
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!supabase) return;
    const turn = ++latest.current;
    const [open, used] = await Promise.all([
      inCare
        ? supabase.rpc("list_shelter_pet_offers", { p_shelter_pet_id: petId })
        : { data: [], error: null },
      supabase.rpc("list_shelter_offer_claims", {
        p_shelter_organization_id: orgId,
        p_shelter_pet_id: petId,
      }),
    ]);
    if (turn !== latest.current) return;
    setOffers(open.error ? null : (open.data ?? []));
    setClaims(used.error ? null : (used.data ?? []));
  }, [inCare, orgId, petId]);
  useEffect(() => {
    void load();
    return () => {
      latest.current++;
    };
  }, [load]);

  async function claim(offer: Offer) {
    if (!supabase || busyId) return;
    setBusyId(offer.offer_id);
    setProblem({ offerId: "", text: "" });
    const { data, error } = await supabase.rpc("claim_shelter_pet_offer", {
      p_shelter_pet_id: petId,
      p_offer_id: offer.offer_id,
      p_expected_offer_version_id: offer.offer_version_id,
      p_expected_tier: offer.tier,
    });
    const made = data?.[0];
    if (error || !made)
      setProblem({ offerId: offer.offer_id, text: shelterClaimError(error) });
    else setFresh({ claimId: made.claim_id, code: made.redeem_code });
    await load();
    setBusyId("");
  }

  return (
    <div className="petOffers">
      {inCare ? (
        <section aria-labelledby="pet-offers-title">
          <h3 id="pet-offers-title">Offers for {pet.pet_name}</h3>
          <p className="adoptionForm__note">
            Get a code and show it to the business. Each use counts for{" "}
            {pet.pet_name}, also after adoption. Unused codes close when{" "}
            {pet.pet_name} leaves your care.
          </p>
          {offers === undefined && <p role="status">Loading offers…</p>}
          {offers === null && (
            <p role="alert" className="shelterAdoptions__error">
              We couldn’t load the offers. Try again.
            </p>
          )}
          {offers?.length === 0 && (
            <p>No offers for pets are open right now.</p>
          )}
          {!!offers?.length && (
            <ul>
              {offers.map((offer) => {
                const blocked = offerBlocked(offer);
                const scope =
                  offer.scope_group_name || offer.scope_item_names?.join(", ");
                return (
                  <li key={offer.offer_id} className="petOffer">
                    <div>
                      <h4>{offer.title}</h4>
                      <p>{offer.business_name}</p>
                    </div>
                    <p className="petOffer__value">
                      {benefitDescription(offer.benefit) ?? offer.summary}
                      {scope ? ` on ${scope}` : ""}
                    </p>
                    <details className="adoptedPet__card">
                      <summary>Terms and how to use it</summary>
                      <p>{offer.redemption_instructions}</p>
                      <p>{offer.terms}</p>
                      {offer.disclosure && <p>{offer.disclosure}</p>}
                      {offer.ends_at && <p>Ends {day(offer.ends_at)}.</p>}
                    </details>
                    {offer.open_claim_id ? (
                      <OfferCode
                        key={offer.open_claim_id}
                        claimId={offer.open_claim_id}
                        offerTitle={offer.title}
                        source="shelter_claim_code"
                        initialCode={
                          fresh.claimId === offer.open_claim_id
                            ? fresh.code
                            : ""
                        }
                      />
                    ) : blocked ? (
                      <p className="adoptionForm__note">{blocked}</p>
                    ) : (
                      <div className="adoptedPet__actions">
                        <Button
                          disabled={!!busyId}
                          aria-label={`Get a code for ${offer.title}`}
                          onClick={() => void claim(offer)}
                        >
                          {busyId === offer.offer_id
                            ? "Getting the code…"
                            : "Get a code"}
                        </Button>
                      </div>
                    )}
                    {problem.offerId === offer.offer_id && (
                      <FormStatus message={problem.text} isError />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <p>
          {pet.pet_name} is no longer in your care, so your shelter can’t use
          its offers.
        </p>
      )}

      <section aria-labelledby="pet-used-title">
        <h3 id="pet-used-title">Codes your shelter got</h3>
        {claims === undefined && <p role="status">Loading…</p>}
        {claims === null && (
          <p role="alert" className="shelterAdoptions__error">
            We couldn’t load your shelter’s codes. Try again.
          </p>
        )}
        {claims?.length === 0 && <p>Nothing yet.</p>}
        {!!claims?.length && (
          <ul>
            {claims.map((row) => {
              const [label, tone] = shelterClaimState[row.display_state] ?? [
                row.display_state,
                "neutral" as const,
              ];
              return (
                <li key={row.claim_id} className="petOffer__used">
                  <div>
                    <b>{row.offer_title}</b>
                    <p>
                      {row.business_name} ·{" "}
                      {row.redeemed_at
                        ? `used ${day(row.redeemed_at)}`
                        : `code from ${day(row.claimed_at)}`}
                      {row.claimed_by_name ? ` · ${row.claimed_by_name}` : ""}
                    </p>
                  </div>
                  <Badge tone={tone}>{label}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
