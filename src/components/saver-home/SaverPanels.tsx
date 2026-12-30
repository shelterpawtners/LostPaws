import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { ArrowRight, BadgeCheck, Store } from "lucide-react";
import { Button, Card } from "../../design/ui";
import {
  endingThisWeek,
  isForPet,
  monthName,
  readyClaims,
  saverTabPath,
  usedByMonth,
  usedClaims,
  usedInMonth,
  type SaverClaim,
} from "../../lib/saver-home";
import {
  claimSortLabels,
  sortClaims,
  type ClaimSort,
} from "../../lib/offer-sort";
import { EventAttendancePrompt } from "../events/EventAttendancePrompt";
import { GuardianGivingHistory } from "../giving/GuardianGivingHistory";
import { GuardianActivityTimeline } from "../GuardianActivityTimeline";
import { GuardianProfileLite } from "../GuardianProfileLite";
import { LoadingState } from "../LoadingState";
import { ReissueCode } from "../ReissueCode";
import { OfferInterests } from "./OfferInterests";
import {
  FilterChips,
  OfferRow,
  PetIcon,
  PetPhoto,
  SaverHead,
  SaverLine,
  UsedOffers,
} from "./SaverParts";
import type { GuardianProfile } from "./useGuardianProfile";
import { isCertified, type SaverPet } from "./useSaverData";

export type ClaimsRead = {
  claims: SaverClaim[] | undefined;
  loading: boolean;
  failed: boolean;
  reload: () => void;
};

function MarketplaceBand() {
  return (
    <Link className="saverBand" to="/marketplace">
      <Store aria-hidden="true" />
      <span>
        <b>Browse all offers</b>
        <span>Opens the Marketplace</span>
      </span>
      <ArrowRight aria-hidden="true" />
    </Link>
  );
}

/** Loading, a retry, or the claims. */
function WithClaims({
  read,
  children,
}: {
  read: ClaimsRead;
  children: (claims: SaverClaim[]) => ReactNode;
}) {
  if (read.loading) return <LoadingState>Loading your offers…</LoadingState>;
  if (read.failed || !read.claims)
    return (
      <div className="saverEmpty">
        <p role="status">Your offers didn’t load.</p>
        <Button variant="secondary" onClick={read.reload}>
          Try again
        </Button>
      </div>
    );
  return children(read.claims);
}

export function OverviewPanel({ read, now }: { read: ClaimsRead; now: Date }) {
  return (
    <>
      <section>
        <SaverHead
          lead
          title="Ready to use"
          help="Offers you claimed and have not used yet. Soonest end date first."
          more={{ label: "My offers", to: saverTabPath("offers") }}
        />
        <WithClaims read={read}>
          {(claims) => {
            const ready = readyClaims(claims);
            return ready.length ? (
              <ul className="saverRows" role="list">
                {ready.slice(0, 3).map((claim) => (
                  <OfferRow key={claim.claim_id} claim={claim} now={now} />
                ))}
              </ul>
            ) : (
              <p className="saverEmpty">
                Nothing ready yet. Claim an offer and it shows up here.
              </p>
            );
          }}
        </WithClaims>
        <MarketplaceBand />
      </section>
      {!!read.claims?.some((claim) => claim.display_state === "redeemed") && (
        <section>
          <SaverHead
            title={`Used in ${monthName(now, now)}`}
            help="Offers a business marked as used this month."
            more={{ label: "All used offers", to: saverTabPath("savings") }}
          />
          <UsedOffers
            claims={usedInMonth(read.claims, now)}
            now={now}
            empty="No offers used yet this month."
          />
        </section>
      )}
    </>
  );
}

export function OffersPanel({ read, now }: { read: ClaimsRead; now: Date }) {
  const [filter, setFilter] = useState("ready");
  const [forWhom, setForWhom] = useState("all");
  const [sort, setSort] = useState<ClaimSort>("default");
  return (
    <section>
      <SaverHead
        lead
        title="My offers"
        help="Show the business the code you saw when you claimed. Lost it? Get a new code here."
      />
      <WithClaims read={read}>
        {(claims) => {
          const inState = (...states: string[]) =>
            claims.filter((claim) => states.includes(claim.display_state));
          const closed = inState("cancelled", "reversed", "disputed");
          const groups = [
            { id: "ready", label: "Ready to use", rows: readyClaims(claims) },
            {
              id: "soon",
              label: "Ending this week",
              rows: endingThisWeek(claims, now),
            },
            { id: "used", label: "Used", rows: usedClaims(claims) },
            { id: "expired", label: "Expired", rows: inState("expired") },
            ...(closed.length
              ? [{ id: "closed", label: "Closed", rows: closed }]
              : []),
          ];
          const group = groups.find(({ id }) => id === filter) ?? groups[0]!;
          const pets = group.rows.filter(isForPet);
          const you = group.rows.filter((claim) => !isForPet(claim));
          const shown = sortClaims(
            forWhom === "pets" ? pets : forWhom === "you" ? you : group.rows,
            sort,
          );
          return (
            <>
              <FilterChips
                label="Show my offers"
                value={group.id}
                onChange={setFilter}
                chips={groups.map(({ id, label, rows }) => ({
                  id,
                  label,
                  count: rows.length,
                }))}
              />
              {!!claims.length && (
                <>
                  <FilterChips
                    label="Who the offers are for"
                    value={forWhom}
                    onChange={setForWhom}
                    chips={[
                      {
                        id: "all",
                        label: "All items",
                        count: group.rows.length,
                      },
                      { id: "pets", label: "Pet items", count: pets.length },
                      { id: "you", label: "Human items", count: you.length },
                    ]}
                  />
                  <label className="saverSort">
                    Sort by
                    <select
                      value={sort}
                      onChange={(event) =>
                        setSort(event.target.value as ClaimSort)
                      }
                    >
                      {Object.entries(claimSortLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {shown.length ? (
                <ul className="saverRows" role="list">
                  {shown.map((claim) => (
                    <OfferRow
                      key={claim.claim_id}
                      claim={claim}
                      now={now}
                      action={
                        claim.display_state === "claimed" && (
                          <ReissueCode
                            claimId={claim.claim_id}
                            offerTitle={claim.offer_title}
                          />
                        )
                      }
                    />
                  ))}
                </ul>
              ) : (
                <p className="saverEmpty">
                  {claims.length
                    ? "None here right now."
                    : "No offers yet. Claim one and it shows up here."}
                </p>
              )}
            </>
          );
        }}
      </WithClaims>
      <MarketplaceBand />
    </section>
  );
}

export function PetsPanel({
  pets,
  photos,
  loading,
  petId,
  read,
  now,
}: {
  pets: SaverPet[];
  photos: Record<string, string>;
  loading: boolean;
  petId: string | null;
  read: ClaimsRead;
  now: Date;
}) {
  const pet = pets.find(({ id }) => id === petId) ?? pets[0];
  if (!pet)
    return (
      <section>
        <SaverHead
          lead
          id="guardian-pets"
          title={loading ? "Your pets" : "Your pet journey starts here"}
        />
        {loading ? (
          <LoadingState>Loading your pets…</LoadingState>
        ) : (
          <div className="saverEmpty">
            <p>
              Add your pet to get a ShelterCARD and see offers for shelter pets.
            </p>
            <div className="saverActions">
              <Button to="/pets/new">Set up your pet</Button>
              <Button variant="secondary" to="/royal-oak/book">
                See the Royal Oak Offer Rewards Book
              </Button>
            </div>
          </div>
        )}
      </section>
    );
  const certified = isCertified(pet);
  return (
    <>
      <section>
        <SaverHead
          lead
          id="guardian-pets"
          title="Your pets"
          more={{ label: "Add another pet", to: "/pets/new" }}
        />
        {pets.length > 1 && (
          <div role="group" className="saverChips" aria-label="Choose a pet">
            {pets.map((item) => (
              <Link
                key={item.id}
                className="saverChip"
                to={saverTabPath("pets", item.id)}
                aria-current={item.id === pet.id ? "true" : undefined}
              >
                <PetIcon species={item.species} />
                {item.name}
              </Link>
            ))}
          </div>
        )}
        <div className="saverPet">
          <PetPhoto species={pet.species} url={photos[pet.id]} />
          <div>
            <h3>{pet.name}</h3>
            <p className="saverPetKind">
              {pet.species}
              {pet.breed ? ` · ${pet.breed}` : ""}
            </p>
            {certified && (
              <p className="saverVerified">
                <BadgeCheck aria-hidden="true" /> Certified Shelter Pet
              </p>
            )}
            <div className="saverActions">
              {certified && (
                <Button to={`/pets/${pet.id}/card`}>Open ShelterCARD</Button>
              )}
              <Button
                variant={certified ? "secondary" : "primary"}
                to={`/pets/${pet.id}`}
              >
                Open pet profile
              </Button>
              {certified ? (
                <Button variant="secondary" to={`/pets/${pet.id}/book`}>
                  {pet.name}’s Offer Rewards Book
                </Button>
              ) : (
                <Button variant="secondary" to="/royal-oak/book">
                  See the Royal Oak Offer Rewards Book
                </Button>
              )}
            </div>
            <p className="saverMeta">
              {pet.adopted_self_reported && !certified
                ? "Verify the adoption, and edit photos, records and Guardians, in the pet profile."
                : "Edit details, photos, records and Guardians in the pet profile."}
            </p>
          </div>
        </div>
      </section>
      <section>
        <SaverHead
          title={`Used for ${pet.name}`}
          help={`Pet offers a business marked as used for ${pet.name}.`}
        />
        <WithClaims read={read}>
          {(claims) => {
            const rows = usedClaims(claims).filter(
              (claim) => isForPet(claim) && claim.pet_id === pet.id,
            );
            return rows.length ? (
              <ul className="saverRows" role="list">
                {rows.map((claim) => (
                  <OfferRow key={claim.claim_id} claim={claim} now={now} />
                ))}
              </ul>
            ) : (
              <p className="saverEmpty">No offers used for {pet.name} yet.</p>
            );
          }}
        </WithClaims>
      </section>
    </>
  );
}

export function SavingsPanel({
  read,
  now,
  session,
}: {
  read: ClaimsRead;
  now: Date;
  session: Session | null;
}) {
  return (
    <>
      <WithClaims read={read}>
        {(claims) => {
          const months = usedByMonth(claims).slice(0, 6);
          const most = Math.max(...months.map(({ pets, you }) => pets + you));
          return (
            <>
              <section>
                <SaverHead
                  lead
                  title="Used by month"
                  help="How many offers a business marked as used. The last six months with a used offer."
                />
                {months.length ? (
                  <>
                    <ul className="saverBars" role="list">
                      {months.map(({ month, pets, you }) => (
                        <li key={month.toISOString()}>
                          <span>{monthName(month, now)}</span>
                          <span className="saverBar" aria-hidden="true">
                            {pets > 0 && (
                              <i
                                data-for="pet"
                                style={{ width: `${(pets / most) * 100}%` }}
                              >
                                {pets}
                              </i>
                            )}
                            {you > 0 && (
                              <i
                                data-for="you"
                                style={{ width: `${(you / most) * 100}%` }}
                              >
                                {you}
                              </i>
                            )}
                          </span>
                          <b>
                            {pets + you}
                            <span className="sp-visually-hidden">
                              {` used: ${pets} for pets, ${you} for you`}
                            </span>
                          </b>
                        </li>
                      ))}
                    </ul>
                    <p className="saverMeta">Purple is pets, teal is you.</p>
                  </>
                ) : (
                  <p className="saverEmpty">
                    No offers used yet. They show up here after a business marks
                    one as used.
                  </p>
                )}
              </section>
              {months.length > 0 && (
                <section>
                  <SaverHead title="Used offers" />
                  <UsedOffers claims={usedClaims(claims)} now={now} empty="" />
                </section>
              )}
            </>
          );
        }}
      </WithClaims>
      <GuardianActivityTimeline session={session} />
    </>
  );
}

export function AccountPanel({
  profile,
  email,
  roleNav,
  admin,
}: {
  profile: GuardianProfile;
  email: string;
  roleNav: ReactNode;
  admin: boolean;
}) {
  return (
    <section>
      <SaverHead lead title="Account Preferences" />
      <div className="saverCards">
        <GuardianProfileLite profile={profile} />
        <div className="saverStack">
          <OfferInterests profile={profile} />
          <Card as="section" aria-labelledby="saver-roles-title">
            <h3 id="saver-roles-title">How I take part</h3>
            {roleNav}
            {admin && (
              <ul className="saverLines" role="list">
                <SaverLine
                  title="Administration"
                  detail="Pet records, access and Store requests"
                  link={{ label: "Open", to: "/administration" }}
                />
              </ul>
            )}
          </Card>
          <Card as="section" aria-labelledby="saver-signin-title">
            <h3 id="saver-signin-title">Sign in and privacy</h3>
            <ul className="saverLines" role="list">
              {email && (
                <li className="saverLine">
                  <div>
                    <b>Email</b>
                    <span className="saverMeta">{email}</span>
                  </div>
                </li>
              )}
              <SaverLine
                title="Password"
                link={{ label: "Change", to: "/account/password" }}
              />
              <SaverLine
                title="My data"
                link={{ label: "Manage", to: "/data-deletion" }}
              />
            </ul>
          </Card>
        </div>
      </div>
    </section>
  );
}

export function OtherPanel({ session }: { session: Session | null }) {
  return (
    <section>
      <SaverHead lead title="Other" />
      <EventAttendancePrompt session={session} />
      <div className="saverCards">
        <Card as="section" aria-labelledby="saver-events-title">
          <h3 id="saver-events-title">Events</h3>
          <ul className="saverLines" role="list">
            <SaverLine
              title="Community events"
              link={{ label: "See events", to: "/events" }}
            />
          </ul>
        </Card>
        <Card as="section" aria-labelledby="saver-help-title">
          <h3 id="saver-help-title">Help</h3>
          <ul className="saverLines" role="list">
            <SaverLine
              title="Questions and my requests"
              detail="Each request gets a reference code"
              link={{ label: "Get help", to: "/support" }}
            />
            <SaverLine
              title="My shared moments"
              detail="Add a photo to an offer you claimed for a pet"
              link={{ label: "Open", to: saverTabPath("savings") }}
            />
          </ul>
        </Card>
      </div>
      <GuardianGivingHistory session={session} />
    </section>
  );
}
