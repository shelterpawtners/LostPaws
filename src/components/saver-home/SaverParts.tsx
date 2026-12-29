import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Cat, Dog, PawPrint, UserRound } from "lucide-react";
import { publicStructuredOfferPath } from "../../lib/marketplace-offers";
import {
  daysLeft,
  isForPet,
  shortDate,
  usedAt,
  type SaverClaim,
} from "../../lib/saver-home";
import { FieldHelp } from "../FieldHelp";
import { BusinessLogo } from "../marketplace/BusinessIdentity";

/** Section heading with an optional help note and link. `lead` marks the
 * heading that takes focus when its tab opens from a link in the page. */
export function SaverHead({
  title,
  help,
  more,
  lead,
  id,
}: {
  title: string;
  help?: string;
  more?: { label: string; to: string };
  lead?: boolean;
  id?: string;
}) {
  return (
    <div className="saverHead">
      <h2 id={id} tabIndex={lead ? -1 : undefined} data-saver-lead={lead}>
        {title}
      </h2>
      {help && <FieldHelp field={title}>{help}</FieldHelp>}
      {more && (
        <Link className="saverMore" to={more.to}>
          {more.label} <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

export function PetIcon({ species }: { species: string }) {
  const kind = species.toLowerCase();
  const Icon = kind === "dog" ? Dog : kind === "cat" ? Cat : PawPrint;
  return <Icon aria-hidden="true" />;
}

export function PetPhoto({ species, url }: { species: string; url?: string }) {
  return (
    <span className="saverPetPhoto" aria-hidden="true">
      {url ? <img src={url} alt="" /> : <PetIcon species={species} />}
    </span>
  );
}

function EndDate({ claim, now }: { claim: SaverClaim; now: Date }) {
  const left = daysLeft(claim, now);
  if (left === null || !claim.available_until)
    return <span className="saverMeta">No end date</span>;
  const ends = `Ends ${shortDate(new Date(claim.available_until), now)}`;
  if (left > 7) return <span className="saverMeta">{ends}</span>;
  return (
    <span className="saverSoon">
      {ends}, {left <= 1 ? "1 day left" : `${left} days left`}
    </span>
  );
}

function ForWhom({ claim }: { claim: SaverClaim }) {
  const pet = isForPet(claim);
  const Icon = pet ? PawPrint : UserRound;
  return (
    <span className="saverFor" data-for={pet ? "pet" : "you"}>
      <Icon aria-hidden="true" />
      {pet ? claim.pet_name || "Your pet" : "You"}
    </span>
  );
}

/** One claimed offer. `action` sits at the end of the row. */
export function OfferRow({
  claim,
  now,
  action,
}: {
  claim: SaverClaim;
  now: Date;
  action?: ReactNode;
}) {
  const state = claim.display_state;
  return (
    <li className="saverRow">
      <BusinessLogo
        name={claim.business_name || claim.offer_title}
        logoPath={claim.business_logo_path}
      />
      <div className="saverRowText">
        <Link
          className="saverRowTitle"
          to={publicStructuredOfferPath(claim.offer_id)}
        >
          {claim.offer_title}
        </Link>
        {claim.business_name && (
          <span className="saverMeta">{claim.business_name}</span>
        )}
        {state === "claimed" ? (
          <EndDate claim={claim} now={now} />
        ) : (
          <span className="saverMeta">
            {state === "redeemed"
              ? `Used ${shortDate(usedAt(claim), now)}`
              : (closedLabel[state] ?? "Closed")}
          </span>
        )}
      </div>
      <ForWhom claim={claim} />
      {action && <div className="saverRowAction">{action}</div>}
    </li>
  );
}

const closedLabel: Record<string, string> = {
  expired: "Expired",
  cancelled: "Cancelled",
  reversed: "Use reversed",
  disputed: "Under review",
};

export type Chip = { id: string; label: string; count: number };

export function FilterChips({
  label,
  chips,
  value,
  onChange,
}: {
  label: string;
  chips: Chip[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="saverChips" role="group" aria-label={label}>
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          className="saverChip"
          aria-pressed={chip.id === value}
          onClick={() => onChange(chip.id)}
        >
          {chip.label} ({chip.count})
        </button>
      ))}
    </div>
  );
}

/** Used offers with the pet and person filter. Dates only, no amounts. */
export function UsedOffers({
  claims,
  now,
  empty,
}: {
  claims: SaverClaim[];
  now: Date;
  empty: string;
}) {
  const [filter, setFilter] = useState("all");
  if (!claims.length) return <p className="saverEmpty">{empty}</p>;
  const pets = claims.filter(isForPet);
  const you = claims.filter((claim) => !isForPet(claim));
  const shown = filter === "pets" ? pets : filter === "you" ? you : claims;
  return (
    <>
      <FilterChips
        label="Show used offers"
        value={filter}
        onChange={setFilter}
        chips={[
          { id: "all", label: "All items", count: claims.length },
          { id: "pets", label: "Pet items", count: pets.length },
          { id: "you", label: "Human items", count: you.length },
        ]}
      />
      {shown.length ? (
        <ul className="saverRows" role="list">
          {shown.map((claim) => (
            <OfferRow key={claim.claim_id} claim={claim} now={now} />
          ))}
        </ul>
      ) : (
        <p className="saverEmpty">None here yet.</p>
      )}
    </>
  );
}

/** A settings line: what it is, its value, and one link. */
export function SaverLine({
  title,
  detail,
  link,
}: {
  title: string;
  detail?: string;
  link: { label: string; to: string };
}) {
  return (
    <li className="saverLine">
      <div>
        <b>{title}</b>
        {detail && <span className="saverMeta">{detail}</span>}
      </div>
      <Link
        className="saverMore"
        to={link.to}
        aria-label={`${link.label}: ${title}`}
      >
        {link.label}
      </Link>
    </li>
  );
}
