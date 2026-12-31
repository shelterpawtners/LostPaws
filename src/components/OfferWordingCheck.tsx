import { useEffect, useState } from "react";
import { Notice } from "../design/ui";
import { checkOfferWording } from "../lib/business-approval";
import type { DraftPreview } from "../lib/structured-offer";
import "./business-approval.css";

/** Long enough that a pause in typing, not each key, asks the server. */
const pauseMs = 900;

function checkedText(offer: DraftPreview["offer"]) {
  return JSON.stringify({
    // The live card's stand-in for an empty title is not the business's text.
    title: offer.title === "Untitled offer" ? null : offer.title,
    summary: offer.summary,
    details: offer.details,
    terms: offer.terms,
    redemption_instructions: offer.redemption_instructions,
    disclosure: offer.disclosure,
    destination_url: offer.destination_url,
    event_title: offer.event_title,
    scope_group_name: offer.scope_group_name,
    scope_item_names: offer.scope_item_names,
    standard_benefit: offer.standard_benefit,
    certified_benefit: offer.certified_benefit,
  });
}

/**
 * Tells a business while it types what would send the offer to our review
 * (D-059 row 14). Only a warning: it can still save and publish.
 */
export function OfferWordingCheck({
  organizationId,
  offer,
}: {
  organizationId: string;
  offer?: DraftPreview["offer"];
}) {
  const [reasons, setReasons] = useState<string[]>([]);
  const text = offer && checkedText(offer);

  useEffect(() => {
    if (!text) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void checkOfferWording(organizationId, JSON.parse(text)).then(
        (found) => current && setReasons(found),
        // Publishing still checks, so a failed warning stays quiet.
        () => current && setReasons([]),
      );
    }, pauseMs);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [organizationId, text]);

  return (
    <div role="status" className="offerHolds">
      {reasons.length > 0 && (
        <Notice tone="warning" title="We would review this offer first">
          <p>
            You can still send it, but it won’t go live until we’ve looked at
            it. To publish right away, change this:
          </p>
          <ul>
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Notice>
      )}
    </div>
  );
}
