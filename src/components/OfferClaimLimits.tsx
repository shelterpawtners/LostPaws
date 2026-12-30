import {
  appliedClaimLimits,
  claimLimitFields,
  type ClaimLimits,
} from "../lib/offer-claim-limits";

export function OfferClaimLimits({
  limits: published,
  side,
  headingLevel,
}: {
  limits: ClaimLimits;
  side?: string | null;
  headingLevel: 2 | 4;
}) {
  const limits = appliedClaimLimits(published, side);
  const configured = claimLimitFields.filter(({ key }) => limits[key] != null);
  if (!configured.length) return null;
  const Heading = headingLevel === 2 ? "h2" : "h4";
  return (
    <section aria-label="Claim limits">
      <Heading>Claim limits</Heading>
      <ul>
        {configured.map(({ key, label }) => (
          <li key={key}>
            {label} {limits[key]?.toLocaleString()}
          </li>
        ))}
      </ul>
      {limits.availability_limit != null && (
        <p>The total counts offers used. A claim does not reserve one.</p>
      )}
    </section>
  );
}
