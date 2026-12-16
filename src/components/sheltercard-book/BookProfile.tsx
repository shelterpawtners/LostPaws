import { BadgeCheck } from "lucide-react";
import { Badge } from "../../design/ui";
import type { PetRecord } from "../pawsport/pawsport-record";

/** The opening pages: who the pet is. No health fields are rendered here. */
export function BookProfile({
  pet,
  photo,
  redeemed,
}: {
  pet: PetRecord;
  photo?: string;
  redeemed?: number;
}) {
  const { identity, certification: cert, guardian } = pet;
  const confirmed = cert && !cert.revoked;
  const kind = [identity.species, identity.breed].filter(Boolean).join(", ");
  const rows: [string, string | undefined][] = [
    ["Species and breed", kind || undefined],
    ["Adopted", confirmed ? cert.issued.replace(/^\d+ /, "") : undefined],
    ["Shelter", cert?.shelter],
    [
      "Guardian",
      guardian
        ? `${guardian.role}, since ${guardian.since ?? "adoption"}`
        : undefined,
    ],
    ["Card number", pet.passportNo],
    ["Rewards used", redeemed === undefined ? undefined : String(redeemed)],
  ];
  const journey = pet.journey.slice(0, 4);
  return (
    <div className="scbProfile">
      {photo && (
        <img
          className="scbPhoto"
          src={photo}
          alt={`${identity.name}, photo from the Guardian`}
        />
      )}
      <h2 className="scbPageTitle">About {identity.name}</h2>
      {confirmed && (
        <p>
          <Badge tone="success" icon={<BadgeCheck aria-hidden="true" />}>
            Shelter confirmed
          </Badge>
        </p>
      )}
      <dl className="scbFacts">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {journey.length > 0 && (
        <>
          <h3 className="scbSubTitle">{identity.name}’s journey</h3>
          <ol className="scbJourney">
            {journey.map((step, i) => (
              <li key={i}>
                {step.date && <span className="scbMuted">{step.date}</span>}{" "}
                {step.title}
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="scbPrivacy">
        We use {identity.name}’s species and your area only. Health records stay
        private and are never used to pick offers.
      </p>
    </div>
  );
}
