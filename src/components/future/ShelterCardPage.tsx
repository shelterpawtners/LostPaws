import { ArrowRight, BadgeCheck, Tag } from "lucide-react";
import { Button, Card, PageHeader, Section } from "../../design/ui";
import { MotionLoop, ShelterCardFolio } from "../sheltercard-motion";
import "./sheltercard.css";

export function ShelterCardPage() {
  return (
    <article className="shelterCardPage">
      <section
        className="shelterCardHero sp-inverse"
        aria-labelledby="sheltercard-title"
      >
        <div className="sp-container shelterCardHeroInner">
          <div>
            <PageHeader
              titleId="sheltercard-title"
              className="shelterCardIntro"
              title="ShelterCARD rewards verified adoptions."
              lead="ShelterCARD unlocks Savings for the life of your shelter pet from participating local businesses. Offer terms apply. It takes a verified shelter or rescue adoption, and offers are subject to availability."
              actions={
                <Button className="shelterCardBrowse" to="/marketplace">
                  Browse offers <ArrowRight aria-hidden="true" />
                </Button>
              }
            />
            <p className="shelterCardAccess">
              Core access is always free for Guardians.
            </p>
          </div>

          <Card
            as="section"
            aria-labelledby="sheltercard-rewards-title"
            className="shelterCardRewards"
          >
            <h2 id="sheltercard-rewards-title">What you can claim</h2>
            <dl className="shelterCardTiers">
              <div>
                <dt>
                  <Tag aria-hidden="true" />
                  Standard rewards
                </dt>
                <dd>Open to anyone who meets the offer’s terms.</dd>
              </div>
              <div className="shelterCardCertified">
                <dt>
                  <BadgeCheck aria-hidden="true" />
                  Certified Shelter Pet rewards
                </dt>
                <dd>
                  With a verified adoption, you may qualify for a bigger reward
                  or an offer reserved for shelter pet Guardians.
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </section>

      <Section
        className="shelterCardCover"
        aria-labelledby="sheltercard-cover-title"
      >
        <div className="shelterCardCoverLayout">
          <div className="shelterCardCoverCopy">
            <h2 id="sheltercard-cover-title">
              Your ShelterCARD is the cover. The offers are inside.
            </h2>
            <p>
              Lift the card to open a booklet of offers, then redeem one and
              watch the card take its punch. Every fifth punch is a violet
              milestone.
            </p>
            <p className="shelterCardSampleNote">
              This is a sample to try. Real offers come from participating
              businesses, subject to availability and each offer’s terms.
            </p>
          </div>
          <ShelterCardFolio redeemed={4} />
        </div>
        <div className="shelterCardLoops">
          <MotionLoop
            name="reveal"
            caption={
              <>
                <strong>The card</strong>A hard ShelterCARD with ten house
                punches.
              </>
            }
          />
          <MotionLoop
            name="booklet"
            caption={
              <>
                <strong>The booklet</strong>Lift the card to see the offers
                inside.
              </>
            }
          />
          <MotionLoop
            name="punch"
            caption={
              <>
                <strong>The punch</strong>Each redeemed offer adds a punch.
              </>
            }
          />
        </div>
      </Section>

      <Section aria-labelledby="sheltercard-use-title">
        <h2 id="sheltercard-use-title">How to use your adoption reward</h2>
        <ol className="shelterCardSteps">
          <li>
            <h3>Check your pet’s adoption record</h3>
            <p>
              Eligibility comes from the verified adoption on your pet’s Digital
              Pet Passport. If you adopted before joining, the primary Guardian
              can open the pet’s record and submit adoption evidence for review.
            </p>
            <Button to="/dashboard" variant="ghost">
              Go to your dashboard <ArrowRight aria-hidden="true" />
            </Button>
          </li>
          <li>
            <h3>Find an offer that fits</h3>
            <p>
              Participating businesses choose when and where an offer is
              available. Check the dates, terms and claim limits before you
              claim.
            </p>
          </li>
          <li>
            <h3>Follow the offer’s instructions</h3>
            <p>
              Sign in to claim, choose an eligible pet if prompted, and follow
              the business’s instructions to use the reward.
            </p>
          </li>
        </ol>
      </Section>

      <Section
        tone="subtle"
        className="shelterCardParticipation"
        aria-labelledby="sheltercard-participation-title"
      >
        <h2 id="sheltercard-participation-title">Take part in the pilot</h2>
        <p className="shelterCardGeography">
          The pilot is free to join. Sign-ups are accepted nationwide. Michigan
          in 2027, expanding in 2028. Sign up now.
        </p>
        <div className="shelterCardPaths">
          <section aria-labelledby="sheltercard-pawtners-title">
            <h3 id="sheltercard-pawtners-title">Businesses</h3>
            <p>
              List your business and publish offers. You set the reward, dates
              and limits, and every new offer includes a reward for Certified
              Shelter Pets.
            </p>
            <Button to="/participate/pet-businesses" variant="ghost">
              Learn how to publish offers <ArrowRight aria-hidden="true" />
            </Button>
          </section>
          <section aria-labelledby="sheltercard-shelters-title">
            <h3 id="sheltercard-shelters-title">Shelters and rescues</h3>
            <p>
              Find your organization in the shelter directory and review the
              details Guardians can see.
            </p>
            <Button to="/shelters" variant="ghost">
              Find your shelter listing <ArrowRight aria-hidden="true" />
            </Button>
          </section>
        </div>
      </Section>
    </article>
  );
}
