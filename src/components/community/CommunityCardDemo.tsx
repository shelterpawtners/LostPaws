/**
 * "See it with Ruby" on a community page (owner ask 2026-12-17): Ruby, the
 * ShelterPawtners family dog, carries this community's edition of the
 * ShelterCARD. The card is the cover of its Book of offers: it tilts in the
 * hand, lifts to open the booklet, and redeeming an offer closes it and lands
 * a punch. The card itself looks like a real issued card (owner, 2026-12-17);
 * a small caption beside it says it's an example while the shelter hasn't
 * agreed to a partnership and the offers are samples.
 */
import { ShelterCardFolio } from "../sheltercard-motion";
import {
  COMMUNITY_SAMPLE_OFFERS,
  RUBY_AVATAR,
  RUBY_NAME,
  RUBY_PHOTO,
  rubyCard,
} from "../sheltercard-motion/ruby";
import "./community.css";

/**
 * The caption beside Ruby's card. Set to null once the shelter agrees to a
 * partnership and the offers are real.
 */
const EXAMPLE_CAPTION: string | null =
  "Example ShelterCARD. The offers shown are samples.";

export function CommunityCardDemo({
  city,
  shelter,
}: {
  city: string;
  shelter: string;
}) {
  const card = rubyCard({ community: city, shelter, photoSrc: RUBY_PHOTO });
  return (
    <section
      className="communityBlock communityDemo"
      aria-labelledby="community-card-demo"
    >
      <div className="communityDemo__text">
        <div className="communitySectionHead">
          <img
            className="communityDemo__avatar"
            src={RUBY_AVATAR}
            alt=""
            width={64}
            height={64}
            loading="lazy"
            decoding="async"
          />
          <h2 id="community-card-demo">See it with {RUBY_NAME}</h2>
          <p>
            {RUBY_NAME} is the ShelterPawtners family dog. This is her {city}{" "}
            edition ShelterCARD, and it doubles as the cover of the Book of
            offers.
          </p>
        </div>
        <ol className="communityDemo__steps">
          <li>
            <strong>Lift the card.</strong> The Book of offers opens underneath.
          </li>
          <li>
            <strong>Redeem an offer.</strong> Show the card at the counter.
          </li>
          <li>
            <strong>Get a punch.</strong> Every fifth one is a milestone.
          </li>
        </ol>
      </div>
      <div className="communityDemo__card">
        <ShelterCardFolio
          card={card}
          redeemed={card.redeemed}
          offers={COMMUNITY_SAMPLE_OFFERS}
          note="Sample offers. Terms vary by business."
          tilt
          label={`${RUBY_NAME}’s ${city} edition ShelterCARD and Book of offers`}
        />
        {EXAMPLE_CAPTION && (
          <p className="communityDemo__caption">{EXAMPLE_CAPTION}</p>
        )}
      </div>
    </section>
  );
}
