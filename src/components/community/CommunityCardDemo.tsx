/**
 * "See it with Ruby" on a community page (owner ask 2026-12-17): Ruby, the
 * ShelterPawtners family dog, carries this community's edition of the
 * ShelterCARD. The card is the cover of its Book of offers: it tilts in the
 * hand, lifts to open the booklet, and redeeming an offer closes it and lands
 * a punch. The card is RubyExampleCard, shared with other pages.
 */
import { RubyExampleCard } from "../sheltercard-motion";
import { RUBY_AVATAR, RUBY_NAME } from "../sheltercard-motion/ruby";
import "./community.css";

export function CommunityCardDemo({
  city,
  shelter,
}: {
  city: string;
  shelter: string;
}) {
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
      <RubyExampleCard
        className="communityDemo__card"
        community={city}
        shelter={shelter}
      />
    </section>
  );
}
