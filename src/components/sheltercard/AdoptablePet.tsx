/**
 * "I'm adoptable" (issue 607 S6): the public card page of a pet its shelter is
 * offering for adoption, with the shelter's photo and a link to share. No
 * contact, microchip or health details.
 */
import { Share2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../design/ui";
import type { Adoptable } from "../../lib/adoptable-pet";
import {
  cardQrUrl,
  shelterInitials,
  type ShelterCardModel,
} from "../../lib/sheltercard-card";
import { usePetPhoto } from "../../lib/shelter-pet-photo";
import { CardOffers } from "./CardOffers";
import { ShelterCardFront } from "./ShelterCard";

export function AdoptablePet({ pet, code }: { pet: Adoptable; code: string }) {
  const [shared, setShared] = useState<"copied" | "manual">();
  const photo = usePetPhoto(pet.photoPath);
  const url = cardQrUrl(window.location.origin, code, import.meta.env.BASE_URL);
  const card: ShelterCardModel = {
    status: "certified",
    // Still with the shelter, so no "Certified Adopted" seal.
    adopted: false,
    petName: pet.name,
    shelter: pet.shelter,
    shelterInitials: shelterInitials(pet.shelter),
    code,
    redeemed: 0,
    filled: 0,
    card: 1,
    punches: [],
  };

  async function share() {
    setShared(undefined);
    try {
      if (navigator.share) {
        await navigator.share({ title: `${pet.name} is adoptable`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShared("copied");
    } catch (error) {
      // Closing the share sheet is not a failure.
      if ((error as Error).name !== "AbortError") setShared("manual");
    }
  }

  return (
    <div className="section shell scPage scPublic">
      <meta name="robots" content="noindex" />
      <div className="scPublic__top has-card">
        <div className="scPublic__check">
          <div className="scAdopt__head">
            <h1>I’m {pet.name}, and I’m adoptable</h1>
            <p>{pet.shelter} is looking for my Guardian.</p>
          </div>
          {photo !== null && (
            <div className="scAdopt__photo">
              {photo && <img src={photo} alt={`Photo of ${pet.name}`} />}
            </div>
          )}
          <dl className="scPublic__facts">
            {[...pet.facts, ["Card number", code]].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="scAdopt__share">
            <Button onClick={() => void share()}>
              <Share2 aria-hidden="true" size={18} /> Share {pet.name}
            </Button>
            <p role="status">{shared === "copied" && "Link copied."}</p>
            {shared === "manual" && (
              <label>
                Copy this link
                <input
                  readOnly
                  value={url}
                  onFocus={(event) => event.target.select()}
                />
              </label>
            )}
          </div>
        </div>
        <section className="scFace" aria-label={`${pet.name}’s ShelterCARD`}>
          <ShelterCardFront model={card} fromLabel="From" />
        </section>
      </div>
      <section className="scPublic__counter" aria-labelledby="sc-meet-title">
        <h2 id="sc-meet-title">Meet {pet.name}</h2>
        <p>
          Ask {pet.shelter} about {pet.name} and give them the card number. The
          shelter decides on every adoption. If you adopt {pet.name}, this
          becomes your ShelterCARD.
        </p>
        <p className="scAdopt__placeholder">
          [Placeholder: health information is not shown until its wording has
          been reviewed. Ask the shelter.]
        </p>
      </section>
      <CardOffers
        title={`ShelterCARD offers for ${pet.name}`}
        species={pet.species}
        book={{
          to: "/royal-oak/book#offers",
          label: "See every offer in the Offer Rewards Book",
        }}
      />
      <p className="scPublic__note">
        Details come from {pet.shelter} and can change. This page shows no
        contact details, microchip number or health records.{" "}
        <Link to="/sheltercard">How ShelterCARD works</Link>
      </p>
    </div>
  );
}
