import { Link, useLocation } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { Badge, Button, PageHeader } from "../design/ui";
import { LostPawsActivation } from "./LostPawsActivation";
import "./RaveShelterMission.css";

/**
 * RAVE Shelter (/rave) is the evergreen marketplace and vendor program.
 *
 * It deliberately does NOT look or read like /lostpaws. LostPaws is a
 * campaign for one festival family and leads with full-bleed artwork and
 * community feeling; this page is the system behind it, so it leads
 * typographically with the brand line, states the exchange in as few words as
 * possible, and sends each of its two audiences to one obvious next step.
 * Owner direction (2026-09-12) was to cut wording that convolutes the message.
 */
export function RaveShelterMission({
  session,
  authLoading,
}: {
  session: Session | null;
  authLoading: boolean;
}) {
  const location = useLocation();
  if (location.pathname === "/lostpaws")
    return <LostPawsActivation session={session} authLoading={authLoading} />;

  const base = import.meta.env.BASE_URL;
  // Mark-only lockup: the full lockup bakes in a retired tagline (D-047),
  // and the h1 already states the brand line.
  const raveLogo = `${base}brand/RAVE Shelter/rave-shelter-logo-mark.svg`;

  return (
    <div className="rsmPage" data-surface="inverse">
      <section className="rsmHero" aria-labelledby="rsm-title">
        <div className="rsmWrap rsmHeroGrid">
          <div className="rsmHeroCopy">
            <PageHeader
              titleId="rsm-title"
              title={
                <>
                  RAVE Shelter{" "}
                  <span>— Rewarding Adoption with Vendor Exclusives</span>
                </>
              }
            />
            <p className="rsmLead">
              Browse festival gear, art, and everyday finds from participating
              Pawtners. Shelter contributions apply to eligible sales under each
              offer's terms.
            </p>
            <div className="rsmActions">
              <Button to="/marketplace?channel=rave">
                Browse offers for Human Guardians
              </Button>
              <Button variant="secondary" to="/register?type=rave_vendor">
                Join as a Pawtner
              </Button>
            </div>
          </div>
          <div className="rsmHeroMark">
            <img
              src={raveLogo}
              alt="RAVE Shelter"
              width={520}
              height={281}
              loading="eager"
            />
          </div>
        </div>
      </section>

      <section className="rsmBeats" aria-label="How RAVE Shelter works">
        <div className="rsmWrap rsmBeatsRow">
          <div className="rsmBeat">
            <span>01</span>
            <h2>You shop</h2>
            <p>Gear you actually want, from independent Pawtners.</p>
          </div>
          <div className="rsmBeat">
            <span>02</span>
            <h2>You save</h2>
            <p>Participating offers, on each Pawtner's own terms.</p>
          </div>
          <div className="rsmBeat">
            <span>03</span>
            <h2>Shelters gain</h2>
            <p>
              Pawtners can choose to send a share of eligible sales to a
              shelter.
            </p>
          </div>
        </div>
      </section>

      <section className="rsmDoors" aria-labelledby="rsm-doors-title">
        <div className="rsmWrap">
          <h2 id="rsm-doors-title" className="rsmSectionTitle">
            Two ways in
          </h2>
          <div className="rsmDoorGrid">
            <article className="rsmDoor">
              <Badge tone="info">Shopping</Badge>
              <h3>Find offers worth using</h3>
              <div className="rsmCardActions">
                <Button variant="secondary" to="/marketplace?channel=rave">
                  Browse offers for Human Guardians
                </Button>
                <Link className="rsmTextLink" to="/register?type=guardian">
                  Create a Guardian account
                </Link>
              </div>
            </article>

            <article className="rsmDoor rsmDoorVendor">
              <Badge tone="info">Selling</Badge>
              <h3>Reach people already looking</h3>
              <div className="rsmCardActions">
                <Button variant="secondary" to="/register?type=rave_vendor">
                  Join RAVE Shelter
                </Button>
                <Link className="rsmTextLink" to="/hero-vendor">
                  Hero Pawtner program
                </Link>
              </div>
            </article>
          </div>
          <p className="rsmShelterNote">
            Running a shelter or rescue? It is free.{" "}
            <Link to="/register?type=shelter">Register a shelter</Link>
          </p>
        </div>
      </section>

      <section className="rsmStraight" aria-labelledby="rsm-straight-title">
        <div className="rsmWrap rsmStraightGrid">
          <h2 id="rsm-straight-title">Straight answers</h2>
          <ul className="rsmStraightList">
            <li>
              <b>Free for shoppers and Pawtners.</b> No subscription to
              participate.
            </li>
            <li>
              <b>Pawtners set their own offers.</b> We do not promise them
              traffic or sales.
            </li>
            <li>
              <b>Giving tools are not live yet.</b> Nothing here moves money,
              and no total is reported as donated.
            </li>
          </ul>
        </div>
      </section>

      <section className="rsmLostPaws" aria-labelledby="rsm-lostpaws-title">
        <div className="rsmWrap rsmLostPawsInner">
          <div>
            <p className="rsmEyebrow">Lost Lands community</p>
            <h2 id="rsm-lostpaws-title">
              LostPaws is our Lost Lands initiative.
            </h2>
            <p>
              Same mission, built for the Excision festival family. Other events
              get their own activations.
            </p>
          </div>
          <Link className="rsmTextLink" to="/lostpaws">
            Explore LostPaws — the Lost Lands / Excision community
          </Link>
        </div>
      </section>

      <section
        className="rsmLegal"
        aria-label="RAVE Shelter independence statement"
      >
        <div className="rsmWrap">
          <p>
            RAVE Shelter, LostPaws, and ShelterPawtners are not affiliated with,
            sponsored by, endorsed by, or official programs of Lost Lands,
            Excision, or their affiliates.
          </p>
          <p>
            Savings and vendor contributions apply only where an offer's current
            terms support them. No tax-deductibility is implied.
          </p>
        </div>
      </section>
    </div>
  );
}
