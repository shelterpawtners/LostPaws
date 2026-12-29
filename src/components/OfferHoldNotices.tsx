import { useEffect, useState } from "react";
import { Notice } from "../design/ui";
import { readOfferHolds, type OfferHold } from "../lib/business-approval";
import "./business-approval.css";

function useOfferHolds(organizationId: string, version: unknown) {
  const [holds, setHolds] = useState<OfferHold[]>([]);
  useEffect(() => {
    let current = true;
    void readOfferHolds(organizationId).then(
      (rows) => {
        if (current) setHolds(rows);
      },
      () => {
        if (current) setHolds([]);
      },
    );
    return () => {
      current = false;
    };
  }, [organizationId, version]);
  return holds;
}

function Reasons({ reasons }: { reasons: string[] }) {
  if (!reasons.length) return null;
  return (
    <ul>
      {reasons.map((reason) => (
        <li key={reason}>{reason}</li>
      ))}
    </ul>
  );
}

/** Drafts waiting for our review, and the ones sent back with a reason. */
export function OfferHoldNotices({
  organizationId,
  version,
  titleOf,
}: {
  organizationId: string;
  /** Changes when the offer list reloads. */
  version: unknown;
  titleOf: (offerId: string) => string | undefined;
}) {
  const holds = useOfferHolds(organizationId, version);
  if (!holds.length) return null;
  return (
    <div className="offerHolds">
      {holds.map((hold) => {
        const title = titleOf(hold.offer_id) ?? "Your offer";
        return hold.hold_status === "rejected" ? (
          <Notice
            key={hold.offer_version_id}
            tone="warning"
            role="status"
            title={`${title}: needs a change`}
          >
            <p>We didn’t approve it: {hold.decision_reason}</p>
            <p>Edit the draft, then publish it again.</p>
          </Notice>
        ) : (
          <Notice
            key={hold.offer_version_id}
            tone="info"
            title={`${title}: waiting for our review`}
          >
            <p>It is not live yet. Why we’re checking it:</p>
            <Reasons reasons={hold.reasons} />
            <p>You can wait, or edit the draft and publish it again.</p>
          </Notice>
        );
      })}
    </div>
  );
}

/** Why the draft that was just sent is being checked. */
export function OfferHoldReasons({
  organizationId,
  offerVersionId,
}: {
  organizationId: string;
  offerVersionId: string;
}) {
  const hold = useOfferHolds(organizationId, offerVersionId).find(
    (row) => row.offer_version_id === offerVersionId,
  );
  return hold ? (
    <div className="offerHolds">
      <p>Why we’re checking it:</p>
      <Reasons reasons={hold.reasons} />
    </div>
  ) : null;
}
