import { useEffect, useState } from "react";
import type { Database } from "../../supabase/types/database";
import { Notice } from "../design/ui";
import { supabase } from "../lib/supabase";
import "./business-approval.css";

type Row =
  Database["public"]["Functions"]["my_paused_claims"]["Returns"][number];
export type PausedClaim = Omit<Row, "works_again_on" | "pet_name"> & {
  works_again_on: string | null;
  pet_name: string | null;
};

function day(value: string) {
  // A plain date stays that date in every time zone.
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  });
}

export function pausedClaimText(claim: PausedClaim) {
  if (claim.reason === "business_paused")
    return `${claim.business_name} is paused on Shelter Pawtners, so your code can’t be used for now. This message goes away if it comes back.`;
  return claim.works_again_on
    ? `${claim.business_name} has reached its shelter pledge budget for this month. Your code works again on ${day(claim.works_again_on)}.`
    : `${claim.business_name} has reached its shelter pledge budget for this month, and your code expires before the next one starts. You can claim the offer again next month if it is still open.`;
}

/**
 * Codes the Guardian holds that can't be used right now, and why (D-059 rows
 * 9 and 16). Read each time, so it clears by itself. Nothing is emailed.
 */
export function ClaimPauseNotice() {
  const [claims, setClaims] = useState<PausedClaim[]>([]);
  useEffect(() => {
    if (!supabase) return;
    let current = true;
    void Promise.resolve(supabase.rpc("my_paused_claims")).then(
      ({ data, error }) => {
        if (current && !error && Array.isArray(data)) setClaims(data);
      },
      () => {
        // The counter still refuses the code; this is only an early warning.
      },
    );
    return () => {
      current = false;
    };
  }, []);

  if (!claims.length) return null;
  return (
    <div className="shell offerHolds claimPauses">
      <Notice
        tone="warning"
        role="status"
        title={
          claims.length === 1
            ? "One of your offers can’t be used right now"
            : `${claims.length} of your offers can’t be used right now`
        }
      >
        <ul>
          {claims.map((claim) => (
            <li key={claim.claim_id}>
              <strong>{claim.offer_title}</strong>
              {claim.pet_name && ` for ${claim.pet_name}`}:{" "}
              {pausedClaimText(claim)}
            </li>
          ))}
        </ul>
      </Notice>
    </div>
  );
}
