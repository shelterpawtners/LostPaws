/**
 * The public layer of the ShelterCARD pet page (issue 610 P1b, D6 and D7).
 * Opens at /verify/:code, where the card's QR points, and at /pets/:petId/card
 * for anyone who isn't the pet's Guardian. Built for a person at a counter with
 * a phone: the answer first, then what to compare with the card, then offers.
 *
 * Shows only what `public_sheltercard` returns: the check, the shelter, the
 * date, the card number, and the pet's name, species and breed. A pet its
 * shelter is offering for adoption gets the "I'm adoptable" view instead,
 * from `public_adoptable_pet` (issue 607 S6). Only that view has a photo. Never the Guardian, a
 * location, health records or offer activity.
 */
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "../../design/ui";
import {
  toPublicCard,
  type PublicCard,
  type PublicCardRow,
} from "../../lib/sheltercard-card";
import { supabase } from "../../lib/supabase";
import { toAdoptable, type Adoptable } from "../../lib/adoptable-pet";
import { LoadingState } from "../LoadingState";
import { AdoptablePet } from "./AdoptablePet";
import { CardOffers } from "./CardOffers";
import { ShelterCardFront } from "./ShelterCard";
import "./sheltercard.css";

type Result = (PublicCard | { status: "loading" | "limited" | "error" }) & {
  /** Set only while the shelter offers this pet for adoption. */
  adoptable?: Adoptable;
};

/** /verify/:code. */
export function PublicShelterCardPage() {
  const { code = "" } = useParams();
  return <PublicShelterCard key={code} cardRef={code} />;
}

export function PublicShelterCard({
  cardRef,
  petId,
}: {
  /** The printed SC code, or the pet's id. */
  cardRef: string;
  /** Set at /pets/:petId/card, so a Guardian can sign in and return here. */
  petId?: string;
}) {
  const [result, setResult] = useState<Result>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setResult({ status: "loading" });
    const db = supabase;
    if (!db) {
      setResult({ status: "error" });
      return;
    }
    const load = async (): Promise<Result> => {
      const { data, error } = await db.rpc("public_sheltercard", {
        p_ref: cardRef,
      });
      if (error)
        return {
          status: error.hint === "too_many_attempts" ? "limited" : "error",
        };
      const card = toPublicCard((data as PublicCardRow[] | null)?.[0]);
      if (card.status !== "certified") return card;
      // If this read fails, the card check above still stands on its own.
      const listed = await db.rpc("public_adoptable_pet", { p_ref: cardRef });
      return { ...card, adoptable: toAdoptable(listed.data?.[0]) };
    };
    void load().then((next) => {
      if (current) setResult(next);
    });
    return () => {
      current = false;
    };
  }, [cardRef, attempt]);

  if (result.status === "loading")
    return <LoadingState>Checking the ShelterCARD…</LoadingState>;

  const model = "model" in result ? result.model : undefined;
  if (result.adoptable && model?.code)
    return <AdoptablePet pet={result.adoptable} code={model.code} />;
  const certified = result.status === "certified";
  const name = model?.petName;
  const verdict = {
    certified: {
      tone: "good",
      Icon: CircleCheck,
      title: name
        ? `${name} is a Certified Shelter Pet`
        : "This ShelterCARD is certified",
      line: "This card was issued through a verified shelter. It is valid today.",
    },
    withdrawn: {
      tone: "bad",
      Icon: CircleX,
      title: "This ShelterCARD was withdrawn",
      line: "It was issued, but it is no longer certified. Don’t accept it for ShelterCARD offers.",
    },
    unknown: {
      tone: "bad",
      Icon: CircleX,
      title: petId
        ? "No public ShelterCARD here"
        : "No ShelterCARD matches this code",
      line: petId
        ? "This pet has no verified shelter adoption to show, or the address is wrong."
        : "Check the card number and try again.",
    },
    limited: {
      tone: "wait",
      Icon: CircleAlert,
      title: "Too many checks",
      line: "Too many incorrect codes were checked from here. Wait a few minutes and try again.",
    },
    error: {
      tone: "wait",
      Icon: CircleAlert,
      title: "The check didn’t load",
      line: "This says nothing about the card. Check your connection and try again.",
    },
  }[result.status];
  const typed = cardRef.trim().toUpperCase().slice(0, 40);
  const facts: [string, string | undefined][] = [
    ["Card number", model?.code ?? (petId ? undefined : typed || "No code")],
    ["Pet", model?.petLine],
    [model?.adopted ? "Adopted from" : "Shelter", model?.shelter],
    [certified ? "Verified" : "Issued", model?.confirmed],
  ];
  const signIn = petId
    ? `/login?next=${encodeURIComponent(`/pets/${petId}/card`)}`
    : "/login";

  return (
    <div className="section shell scPage scPublic">
      {/* A pet's page is for people holding its card, not for search engines. */}
      <meta name="robots" content="noindex" />
      <div className={`scPublic__top${certified ? " has-card" : ""}`}>
        <div className="scPublic__check">
          <div className={`scVerdict scVerdict--${verdict.tone}`} role="status">
            <verdict.Icon aria-hidden="true" />
            <div>
              <h1>{verdict.title}</h1>
              <p>{verdict.line}</p>
            </div>
          </div>
          <dl className="scPublic__facts">
            {facts
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          {result.status === "error" && (
            <Button
              variant="secondary"
              onClick={() => setAttempt((a) => a + 1)}
            >
              Try again
            </Button>
          )}
        </div>
        {certified && model && (
          <section
            className="scFace"
            aria-label={
              name ? `${name}’s ShelterCARD, front` : "ShelterCARD, front"
            }
          >
            <ShelterCardFront
              model={{ ...model, petName: name || "Certified Shelter Pet" }}
              fromLabel={model.adopted ? "Adopted from" : "From"}
            />
          </section>
        )}
      </div>
      {certified && (
        <>
          <section
            className="scPublic__counter"
            aria-labelledby="sc-counter-title"
          >
            <h2 id="sc-counter-title">At the counter</h2>
            <p>
              Compare the card number and pet with the card in front of you.
              This page confirms the card only: to give an offer, redeem the
              offer code.
            </p>
          </section>
          <CardOffers
            title={name ? `Offers for ${name}` : "ShelterCARD offers"}
            species={model?.petLine?.split(",")[0]}
            book={{
              to: "/royal-oak/book#offers",
              label: "See every offer in the Offer Rewards Book",
            }}
          />
        </>
      )}
      <p className="scPublic__note">
        This page never shows the Guardian’s name, contact details, location or
        the pet’s health records.{" "}
        <Link to="/sheltercard">How ShelterCARD works</Link>
        {" · "}
        <Link to={signIn}>Your pet? Sign in for the full card</Link>
      </p>
    </div>
  );
}
