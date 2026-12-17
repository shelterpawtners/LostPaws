/**
 * "See it with Ruby" on a community page (owner ask 2026-12-17): Ruby, the
 * ShelterPawtners family dog, carries this community's edition of the
 * ShelterCARD. The card is the cover of its Book of offers: it tilts in the
 * hand, lifts to open the booklet, and redeeming an offer closes it and lands
 * a punch. Offers are samples and Ruby's card is marked as a demo.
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
        <p className="communityDemo__note">
          Demo card. The offers are samples, and {RUBY_NAME}’s adoption hasn’t
          been verified through ShelterPawtners yet.
        </p>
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
      </div>
    </section>
  );
}
