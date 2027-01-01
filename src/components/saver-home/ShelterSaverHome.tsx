/**
 * The Guardian's home at /dashboard (issue 746, G1). It is the person's page:
 * their photo and name lead, and their pets appear as tiles. The ShelterCARD
 * stays on the pet's own pages, and offers stay in the one Marketplace.
 * Counts only: no dollar totals until OD-003 is decided.
 */
import { Button } from "../../design/ui";
import { ClaimPauseNotice } from "../ClaimPauseNotice";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigationType } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { ArrowRight, Plus, UserRound } from "lucide-react";
import {
  isForPet,
  monthName,
  readyClaims,
  saverTab,
  saverTabPath,
  usedInMonth,
  type SaverClaim,
  type SaverTab,
} from "../../lib/saver-home";
import { AvatarUpload } from "../GuardianProfileLite";
import { LoadingState } from "../LoadingState";
import { ReturnRequestNotice } from "../pet-transfers/ReturnRequestNotice";
import {
  AccountPanel,
  OffersPanel,
  OtherPanel,
  OverviewPanel,
  PetsPanel,
  SavingsPanel,
  type ClaimsRead,
} from "./SaverPanels";
import { PetPhoto } from "./SaverParts";
import { useGuardianProfile } from "./useGuardianProfile";
import {
  isCertified,
  shelterHasReplied,
  useSaverClaims,
  useSaverPets,
  type SaverPet,
} from "./useSaverData";
import "./saver-home.css";

function petStatus(pet: SaverPet) {
  if (isCertified(pet)) return "Certified Shelter Pet";
  if (shelterHasReplied(pet)) return "Shelter replied, we're checking it";
  if (pet.adopted_self_reported) return "Verify adoption";
  const species = pet.species.charAt(0).toUpperCase() + pet.species.slice(1);
  return `${species}${pet.breed ? ` · ${pet.breed}` : ""}`;
}

const offers = (count: number) => (count === 1 ? "offer" : "offers");

/** This month's used offers, or what is ready, or a first step. */
function Headline({ claims, now }: { claims: SaverClaim[]; now: Date }) {
  const used = usedInMonth(claims, now);
  const ready = readyClaims(claims).length;
  if (used.length) {
    const pets = used.filter(isForPet).length;
    return (
      <>
        <p className="saverCount">
          <b>{used.length}</b> {offers(used.length)} used in{" "}
          {monthName(now, now)}
        </p>
        <Link className="saverSplit" to={saverTabPath("savings")}>
          {pets > 0 && (
            <span data-for="pet" style={{ flexGrow: pets }}>
              Pets <b>{pets}</b>
            </span>
          )}
          {used.length > pets && (
            <span data-for="you" style={{ flexGrow: used.length - pets }}>
              You <b>{used.length - pets}</b>
            </span>
          )}
        </Link>
      </>
    );
  }
  if (ready)
    return (
      <p className="saverCount">
        <b>{ready}</b> {offers(ready)} ready to use
      </p>
    );
  if (claims.length)
    return <p className="saverCount">No offers ready right now</p>;
  return (
    <div className="saverFirst">
      <Button to="/marketplace">Claim your first offer</Button>
    </div>
  );
}

const tabLabels: Record<SaverTab, ReactNode> = {
  overview: "Overview",
  offers: "Offers",
  pets: "Pets",
  savings: "Savings",
  account: (
    <>
      Account<span className="saverTabLong"> Preferences</span>
    </>
  ),
  other: "Other",
};

export function ShelterSaverHome({
  session,
  fallbackName,
  roleLabel,
  roleCount,
  roleNav,
  admin,
  status,
}: {
  session: Session | null;
  /** Shown until the private profile has a name. */
  fallbackName: string;
  roleLabel: string;
  roleCount: number;
  roleNav: ReactNode;
  admin: boolean;
  status: string;
}) {
  const { search, hash } = useLocation();
  const navigationType = useNavigationType();
  const tab = saverTab(search, hash);
  const [now] = useState(() => new Date());
  const profile = useGuardianProfile(session);
  const { clearStatus } = profile;
  const { pets, photos, loading, error } = useSaverPets(session);
  const history = useSaverClaims(session);
  const read: ClaimsRead = { ...history, claims: history.data };
  const ready = readyClaims(history.data ?? []).length;
  const name = profile.fullName || fallbackName;
  const overview = tab === "overview";

  // A new tab starts at the top. A link inside the old tab is gone by now, so
  // focus moves to the new tab's heading; a tab link keeps its own focus.
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef(tab);
  useEffect(() => {
    if (previous.current === tab) return;
    previous.current = tab;
    clearStatus();
    if (navigationType === "POP") return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    if (document.activeElement && document.activeElement !== document.body)
      return;
    panel.current
      ?.querySelector<HTMLElement>("[data-saver-lead]")
      ?.focus({ preventScroll: true });
  }, [tab, navigationType, clearStatus]);

  return (
    <div className="saverHome">
      <ClaimPauseNotice />
      <div className="saverHero" data-compact={!overview}>
        <div className="shell saverHeroGrid">
          <div className="saverWho">
            <h1>{name}</h1>
            <p className="saverRole">
              {roleLabel}
              {roleCount > 1 && tab !== "account" && (
                <Link to={saverTabPath("account")}>Switch role</Link>
              )}
            </p>
            {overview && history.data && (
              <Headline claims={history.data} now={now} />
            )}
          </div>
          <div className="saverPhoto" data-empty={!profile.avatarUrl}>
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt="" />
            ) : (
              <UserRound aria-hidden="true" />
            )}
            {overview && !profile.loading && (
              <AvatarUpload
                profile={profile}
                label={profile.avatarUrl ? "Change photo" : "Add your photo"}
              />
            )}
          </div>
          {overview && (
            <>
              <p className="saverPhotoStatus" role="status">
                {profile.status}
              </p>
              <div className="saverMyPets">
                <h2>My pets</h2>
                {loading ? (
                  <LoadingState>Loading your pets…</LoadingState>
                ) : (
                  <ul role="list">
                    {pets.map((pet) => (
                      <li key={pet.id}>
                        <Link className="saverPetTile" to={`/pets/${pet.id}`}>
                          <PetPhoto
                            species={pet.species}
                            url={photos[pet.id]}
                          />
                          <span>
                            <b>{pet.name}</b> <span>{petStatus(pet)}</span>{" "}
                            <span className="sp-visually-hidden">
                              Open pet profile
                            </span>
                          </span>
                          <ArrowRight aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                    {!error && (
                      <li>
                        <Link
                          className="saverPetTile"
                          data-add="true"
                          to="/pets/new"
                        >
                          <Plus aria-hidden="true" />
                          <b>
                            {pets.length
                              ? "Add another pet"
                              : "Set up your pet"}
                          </b>
                        </Link>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <nav className="saverTabs" aria-label="Your home">
        <div className="shell">
          {(Object.keys(tabLabels) as SaverTab[]).map((id) => (
            <Link
              key={id}
              to={saverTabPath(id)}
              aria-current={id === tab ? "page" : undefined}
            >
              {tabLabels[id]}
              {id === "offers" && ready > 0 && (
                <span className="saverTabCount">
                  {ready}
                  <span className="sp-visually-hidden"> ready to use</span>
                </span>
              )}
            </Link>
          ))}
        </div>
      </nav>

      <div className="shell saverPanel" ref={panel}>
        {pets.length > 0 && <ReturnRequestNotice />}
        {tab === "overview" && <OverviewPanel read={read} now={now} />}
        {tab === "offers" && <OffersPanel read={read} now={now} />}
        {tab === "pets" && (
          <PetsPanel
            pets={pets}
            photos={photos}
            loading={loading}
            petId={new URLSearchParams(search).get("pet")}
            read={read}
            now={now}
          />
        )}
        {tab === "savings" && (
          <SavingsPanel read={read} now={now} session={session} />
        )}
        {tab === "account" && (
          <AccountPanel
            profile={profile}
            email={session?.user.email ?? ""}
            roleNav={roleNav}
            admin={admin}
          />
        )}
        {tab === "other" && <OtherPanel session={session} />}
        <p className="saverStatus" role="status" aria-live="polite">
          {error ? `Your pets didn’t load. ${error}` : status}
        </p>
      </div>
    </div>
  );
}
