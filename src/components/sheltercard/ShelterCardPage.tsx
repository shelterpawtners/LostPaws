/**
 * /pets/:petId/card (issue 610 P1 and P1b): the pet's ShelterCARD page, in two
 * layers. A pet's own Guardians get the full card from `pawsport_view` (D2 keeps
 * the database names) with the photo, their name (D8) and punches. Everyone
 * else, signed in or not, gets the public layer (PublicShelterCard.tsx). Only a
 * certified adoption shows the card; pending and withdrawn adoptions get a plain
 * notice. Lazy-loaded (src/main.tsx).
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button, Notice } from "../../design/ui";
import {
  cardQrUrl,
  punchSummary,
  toShelterCard,
} from "../../lib/sheltercard-card";
import { supabase } from "../../lib/supabase";
import { loadCardShelterPage } from "../../lib/card-shelter-page";
import { directoryListingPath } from "../DirectoryListingDetail";
import { LoadingState } from "../LoadingState";
import { NewPunch, useNewPunch } from "../sheltercard-motion/NewPunch";
import { toPetRecord, type PetRecord } from "../pawsport/pawsport-record";
import { CardOffers } from "./CardOffers";
import { PublicShelterCard } from "./PublicShelterCard";
import { ShelterCard } from "./ShelterCard";

type Load =
  | { state: "loading" }
  | { state: "public" }
  | { state: "error" }
  | { state: "ready"; record: PetRecord };

/** The signed-in Guardian's full name: profile first, then sign-up details. */
function useGuardianName() {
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

export function PetShelterCardPage() {
  const { petId = "" } = useParams();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [photo, setPhoto] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const guardianName = useGuardianName();

  useEffect(() => {
    let current = true;
    setLoad({ state: "loading" });
    if (!supabase) {
      setLoad({ state: "error" });
      return;
    }
    const client = supabase;
    void (async () => {
      const { data: auth } = await client.auth.getSession();
      if (!current) return;
      if (!auth.session) return setLoad({ state: "public" });
      const { data, error } = await client.rpc("pawsport_view", {
        p_pet_id: petId,
      });
      if (!current) return;
      if (!error)
        return setLoad({ state: "ready", record: toPetRecord(petId, data) });
      // Not this pet's Guardian (or not a pet): the public layer answers.
      const denied = error.code === "42501" || error.code === "22P02";
      setLoad({ state: denied ? "public" : "error" });
    })().catch(() => {
      if (current) setLoad({ state: "error" });
    });
    return () => {
      current = false;
    };
  }, [petId, attempt]);

  const photoPath =
    load.state === "ready" ? load.record.identity.photoPath : undefined;
  useEffect(() => {
    if (!supabase || !photoPath) return;
    let current = true;
    void supabase.storage
      .from("pet-photos")
      .createSignedUrl(photoPath, 600)
      .then(({ data, error }) => {
        if (current && !error) setPhoto(data?.signedUrl);
      });
    return () => {
      current = false;
    };
  }, [photoPath]);

  const record = load.state === "ready" ? load.record : null;
  const model = useMemo(
    () =>
      record ? toShelterCard(record, { guardianName, photoSrc: photo }) : null,
    [record, guardianName, photo],
  );

  const code = model?.status === "certified" ? model.code : undefined;
  const [shelterPage, setShelterPage] = useState<string>();
  useEffect(() => {
    setShelterPage(undefined);
    if (!code) return;
    let current = true;
    void loadCardShelterPage(petId, code)
      .then((listingId) => {
        if (current && listingId)
          setShelterPage(directoryListingPath(listingId));
      })
      // The card stands without the link.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [petId, code]);

  const newPunch = useNewPunch(
    petId,
    model?.status === "certified" ? model.redeemed : undefined,
  );

  if (load.state === "loading")
    return <LoadingState>Opening the ShelterCARD…</LoadingState>;
  if (load.state === "public")
    return <PublicShelterCard cardRef={petId} petId={petId} />;
  if (!record || !model)
    return (
      <section className="section shell narrow">
        <h1>The ShelterCARD didn’t load</h1>
        <p>Check your connection and try again.</p>
        <p>
          <Button variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </Button>{" "}
          <Link to="/dashboard">Back to your pets</Link>
        </p>
      </section>
    );

  const name = model.petName;
  const back = <Link to={`/pets/${petId}`}>Back to {name}’s profile</Link>;

  if (model.status !== "certified")
    return (
      <section className="section shell narrow scPage">
        {back}
        <h1>{name}’s ShelterCARD</h1>
        {model.status === "withdrawn" ? (
          <Notice tone="warning" title="This ShelterCARD is paused">
            The shelter withdrew its confirmation of this adoption, so the card
            can’t be used for offers. Contact the shelter if you think this is a
            mistake.
          </Notice>
        ) : (
          <Notice tone="info" title="Waiting for the shelter">
            {name}’s ShelterCARD appears here once the shelter confirms the
            adoption. Nothing is needed from you right now.
          </Notice>
        )}
      </section>
    );

  return (
    <div className="section shell scPage">
      <div className="scPage__head">
        {back}
        <h1>{name}’s ShelterCARD</h1>
        <p>
          Show this card at participating businesses. Staff can scan the QR on
          the back to check the adoption.
        </p>
      </div>
      <NewPunch redeemed={model.redeemed} play={newPunch}>
        <ShelterCard
          model={model}
          shelterPage={{ href: shelterPage }}
          qrValue={
            model.code
              ? cardQrUrl(
                  window.location.origin,
                  model.code,
                  import.meta.env.BASE_URL,
                )
              : undefined
          }
        />
      </NewPunch>
      <p className="scPage__summary">
        <strong>{punchSummary(model)}</strong>
        <span>Every fifth punch is violet.</span>
      </p>
      <section className="scPage__pair" aria-labelledby="sc-pair-title">
        <h2 id="sc-pair-title">Use it with the Offer Rewards Book</h2>
        <p>
          {name}’s ShelterCARD pairs with the Offer Rewards Book of
          ShelterCARD-only offers from community businesses. Pick an offer in
          the book, then show this card at the counter. Each offer you redeem
          adds a punch.
        </p>
        <Button to={`/pets/${petId}/book`}>
          Open {name}’s Offer Rewards Book
        </Button>
      </section>
      <CardOffers
        title={`Offers for ${name}`}
        species={record.identity.species}
        book={{
          to: `/pets/${petId}/book#offers`,
          label: `See every offer in ${name}’s book`,
        }}
      />
      {model.code && (
        <section className="scPage__scan" aria-labelledby="sc-scan-title">
          <h2 id="sc-scan-title">What people see when they scan</h2>
          <p>
            The adoption check, {name}’s name and breed, and current offers.
            Never your name, your contact details, {name}’s photo or health
            records.
          </p>
          <Link to={`/verify/${encodeURIComponent(model.code)}`}>
            Open the page a scan shows
          </Link>
        </section>
      )}
    </div>
  );
}
