import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Filter,
  Info,
  Megaphone,
  Sparkles,
  Store,
  TrendingUp,
} from "lucide-react";
import { pledgePayeeNote } from "../../lib/giveback";
import "./Learn.css";
import "./HeroVendor.css";

const heroBenefits = [
  { Icon: Award, label: "Hero badge on your profile and listings" },
  { Icon: Filter, label: "A dedicated Hero filter shoppers can choose" },
  { Icon: TrendingUp, label: "Enhanced placement in discovery" },
  { Icon: Megaphone, label: "Feature and campaign opportunities" },
  { Icon: Sparkles, label: "Community recognition for the commitment" },
  { Icon: BadgeCheck, label: "Impact visibility once reporting is built" },
];

const standardBenefits = [
  "Free registration and business profile",
  "Publish offers with terms you control",
  "List events and how you are taking part",
  "Appear in the marketplace and partner directory",
  "Build a following and repeat customers",
];

const pledgeExamples = [
  ["$15", "Standard", "$1", "$1", "$13"],
  ["$15", "Hero", "$5", "$1", "$9"],
  ["$150", "Hero", "$7.50", "$1", "$141.50"],
];

export function HeroVendorProgram() {
  return (
    <div className="learnPage hvPage">
      <section className="hvHero">
        <div className="learnWrap hvHeroGrid">
          <div>
            <span className="hvKicker">RAVE Shelter Hero Pawtner</span>
            <h1>Every offer helps a shelter. Heroes give more.</h1>
            <p className="learnLead">
              Signing up and making offers is free. Each offer has a donation
              pledge built into the transaction, paid by the business. A Hero
              Pawtner chooses to pledge more.
            </p>
            <div className="hvActions">
              <Link className="learnButton" to="/register?type=rave_vendor">
                Join as a Pawtner <ArrowRight />
              </Link>
              <Link className="hvTextLink" to="/learn/vendors">
                How Pawtner accounts work
              </Link>
            </div>
          </div>
          <aside className="hvHeroBadge" aria-label="Hero Pawtner threshold">
            <Award aria-hidden="true" />
            <p className="hvHeroBadgeFigure">$5</p>
            <p className="hvHeroBadgeLabel">
              or 5% of the sale, whichever is more, on every redeemed offer
            </p>
            <p className="hvHeroBadgeNote">
              Signing up and making offers is free.
            </p>
          </aside>
        </div>
      </section>

      <section className="hvWhy" aria-labelledby="hv-why">
        <div className="learnWrap hvSplit">
          <div>
            <span className="hvKicker">The exchange</span>
            <h2 id="hv-why">We bring you customers. Every offer gives back.</h2>
          </div>
          <div className="hvCopy">
            <p>
              Make a strong first impression, reach people already looking for
              what you sell, and give them a reason to come back. That is the
              job of the platform, and it is free.
            </p>
            <p>
              Every offer carries a pledge, so every redeemed offer benefits a
              shelter. Hero Pawtners choose to give more.
            </p>
            <p className="hvFlywheel">
              More discovery, more sales, more eligible support, more shelter
              impact, stronger loyalty — and back around again.
            </p>
          </div>
        </div>
      </section>

      <section className="hvTiers" aria-labelledby="hv-pledge">
        <div className="learnWrap">
          <h2 id="hv-pledge">How the pledge works</h2>
          <ol className="hvHonestList">
            <li>Make an offer. It is free to post.</li>
            <li>
              Check the breakdown before you publish: the price, the discount,
              your pledge, our $1 fee and what you keep.
            </li>
            <li>
              When a Guardian redeems it, your pledge goes to the shelter on the
              pet’s ShelterCARD, or to your chosen local shelter if the card has
              none. {pledgePayeeNote}
            </li>
          </ol>
          <p>We plan to use a third-party provider to handle the money.</p>
          <div className="hvTableWrap">
            <table className="hvTable">
              <caption>Examples per redeemed offer, before sales tax</caption>
              <thead>
                <tr>
                  <th scope="col">Guardian pays</th>
                  <th scope="col">Level</th>
                  <th scope="col">Pledge</th>
                  <th scope="col">Our fee</th>
                  <th scope="col">You keep</th>
                </tr>
              </thead>
              <tbody>
                {pledgeExamples.map((row) => (
                  <tr key={row.join()}>
                    {row.map((cell, i) => (
                      <td key={i}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="hvTiers" aria-labelledby="hv-tiers">
        <div className="learnWrap">
          <h2 id="hv-tiers">Standard Pawtner or Hero Pawtner</h2>
          <div className="hvTierGrid">
            <article className="hvTierCard">
              <span className="hvTierTag">
                <Store /> Standard Pawtner
              </span>
              <h3>Free to join and post</h3>
              <ul>
                {standardBenefits.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="hvTierNote">
                A pledge of $1 or more on each redeemed offer, paid by the
                business.
              </p>
            </article>

            <article className="hvTierCard hvTierCardHero">
              <span className="hvTierTag">
                <Award /> Hero Pawtner
              </span>
              <h3>
                Everything standard includes, plus recognition for pledging $5
                or 5%, whichever is more
              </h3>
              <ul>
                {heroBenefits.map(({ Icon, label }) => (
                  <li key={label}>
                    <Icon /> {label}
                  </li>
                ))}
              </ul>
              <p className="hvTierNote">
                Recognition is subject to marketplace quality rules, and can be
                withdrawn if listings break them.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="hvHonest" aria-labelledby="hv-honest">
        <div className="learnWrap">
          <h2 id="hv-honest">
            <Info /> What is not settled yet
          </h2>
          <p>
            We would rather tell you this before you sign up than surprise you
            later. These details are being finalized and will be documented
            before any money moves through the platform:
          </p>
          <ul className="hvHonestList">
            <li>
              How refunds and sales tax change a <b>5% pledge</b>.
            </li>
            <li>
              Which recipients qualify, and how that eligibility gets verified.
            </li>
            <li>
              Which third-party provider handles the money, and on what timing a
              shelter is paid.
            </li>
            <li>
              What reporting you receive, and what part of it is informational
              rather than a tax document.
            </li>
          </ul>
          <p className="hvHonestFooter">
            Until that design is reviewed and built, the platform does not move
            money, does not report totals as donated, and makes no
            tax-deductibility claims.
          </p>
        </div>
      </section>

      <section className="hvFinal" aria-labelledby="hv-final">
        <div className="learnWrap hvFinalInner">
          <div>
            <span className="hvKicker">Right now</span>
            <h2 id="hv-final">
              We need businesses to sign up and show demand.
            </h2>
            <p>
              Early registrations are what prove there is a real market here —
              which is what grows Pawtner participation, marketplace inventory,
              and eventually shelter support.
            </p>
          </div>
          <Link className="learnButton" to="/register?type=rave_vendor">
            Create a free Pawtner profile <ArrowRight />
          </Link>
        </div>
      </section>

      <section className="hvLegal" aria-label="Program independence statement">
        <div className="learnWrap">
          <p>
            RAVE Shelter and ShelterPawtners are not affiliated with, sponsored
            by, endorsed by, or official programs of Lost Lands, Excision, or
            their affiliates. Hero Pawtner commitments are made by participating
            businesses; they are not a ShelterPawtners guarantee of any amount
            of shelter funding.
          </p>
        </div>
      </section>
    </div>
  );
}
