import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import {
  formatUsdMinor,
  givingCommitmentsEnabled,
  type GiveBackTotals as Totals,
} from "../../lib/giveback";
import "./Giving.css";

/** Pledged, paid and confirmed side by side. Only confirmed counts as given. */
export function GiveBackTotalsView({ totals }: { totals: Totals }) {
  return (
    <section className="giveBackTotals" aria-labelledby="give-back-totals">
      <h3 id="give-back-totals">Your give-back</h3>
      <dl>
        <div>
          <dt>Pledged</dt>
          <dd>{formatUsdMinor(Number(totals.pledged_minor))}</dd>
        </div>
        <div>
          <dt>Paid to Every.org</dt>
          <dd>{formatUsdMinor(Number(totals.paid_to_giving_partner_minor))}</dd>
        </div>
        <div>
          <dt>Confirmed by the recipient</dt>
          <dd>{formatUsdMinor(Number(totals.confirmed_minor))}</dd>
        </div>
      </dl>
      <p>
        Pledged is not given. Only amounts the recipient confirms count as
        given.
      </p>
    </section>
  );
}

export function GiveBackTotals({ organizationId }: { organizationId: string }) {
  const [totals, setTotals] = useState<Totals | null>(null);
  useEffect(() => {
    if (!givingCommitmentsEnabled || !supabase) return;
    let current = true;
    void supabase
      .rpc("partner_giveback_totals", { p_organization_id: organizationId })
      .then(({ data, error }) => {
        if (current && !error && data) setTotals(data as Totals);
      });
    return () => {
      current = false;
    };
  }, [organizationId]);
  return totals ? <GiveBackTotalsView totals={totals} /> : null;
}
