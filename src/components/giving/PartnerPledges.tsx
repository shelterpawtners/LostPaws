// Issue 583, Phase 1: a Pawtner's own shelter donation pledges in Manage
// offers, and the in-app notice for pledges ending within 30 days. No email
// is sent here; giveback_reminders_due is the query a later sender will use.
import { useEffect, useState } from "react";
import { CalendarClock, CirclePause, TriangleAlert } from "lucide-react";
import { supabase } from "../../lib/supabase";
import {
  givingCommitmentsEnabled,
  pledgeBudgetLine,
  pledgeDay,
  pledgeLimits,
  pledgeStatusLine,
  pledgeSummary,
  pledgesEndingSoon,
  type PartnerPledge,
} from "../../lib/giveback";
import { GivesBackBadge } from "./OfferGiveBack";
import "./Giving.css";

/** The organization's active pledges; always empty while the flag is off. */
export function usePartnerPledges(organizationId: string, attempt = 0) {
  const [pledges, setPledges] = useState<PartnerPledge[]>([]);
  useEffect(() => {
    setPledges([]);
    if (!givingCommitmentsEnabled || !supabase) return;
    let current = true;
    void supabase
      .rpc("partner_giveback_pledges", { p_organization_id: organizationId })
      .then(({ data, error }) => {
        if (current && !error && Array.isArray(data))
          setPledges(data as PartnerPledge[]);
      });
    return () => {
      current = false;
    };
  }, [organizationId, attempt]);
  return pledges;
}

function daysLeftText(days: number) {
  if (days === 0) return "ends today";
  return days === 1 ? "ends tomorrow" : `ends in ${days} days`;
}

/** In-app reminder: pledges ending within 30 days, soonest first. */
function EndingNotice({ pledges }: { pledges: PartnerPledge[] }) {
  const ending = pledgesEndingSoon(pledges);
  if (!ending.length) return null;
  return (
    <section className="pledgeEnding" aria-labelledby="pledge-ending-title">
      <h3 id="pledge-ending-title">
        <CalendarClock aria-hidden="true" />
        {ending.length === 1
          ? "A shelter donation pledge ends soon"
          : `${ending.length} shelter donation pledges end soon`}
      </h3>
      <ul>
        {ending.map((pledge) => (
          <li key={pledge.commitment_id}>
            {`${pledge.offer_title ?? "All your rewards"}: your pledge to ${pledge.recipient_name} ${daysLeftText(pledge.days_left)} (${pledgeDay(pledge.ends_on)}).`}
          </li>
        ))}
      </ul>
      <p>
        When a pledge ends, its “Gives back” badge comes off the reward and
        nothing more is pledged. Your reward itself doesn’t change. We show this{" "}
        {pledgeLimits.reminderDays} days before a pledge ends.
      </p>
    </section>
  );
}

/** D-055: the 80% warning, or the red flag once the offer has paused. */
function BudgetFlag({ pledge }: { pledge: PartnerPledge }) {
  if (pledge.budget_state === "paused")
    return (
      <p className="pledgeBudget pledgeBudget-paused">
        <CirclePause aria-hidden="true" />
        <span>
          <strong>Offer paused: out of pledge budget.</strong> What is left does
          not cover another full pledge, so no new codes are given out. Codes
          already claimed still work and keep their full pledge. The offer opens
          again when a new month starts or unused codes expire.
        </span>
      </p>
    );
  if (pledge.budget_state === "warning")
    return (
      <p className="pledgeBudget pledgeBudget-warning">
        <TriangleAlert aria-hidden="true" />
        <span>
          <strong>At least 80% of this month’s pledge budget is taken.</strong>{" "}
          The offer pauses when the rest does not cover a full pledge.
        </span>
      </p>
    );
  return null;
}

/** Everything about pledges that needs attention: budgets first, then endings. */
export function PledgesEndingNotice({ pledges }: { pledges: PartnerPledge[] }) {
  const short = pledges.filter((pledge) => pledge.budget_state !== "open");
  return (
    <>
      {short.length > 0 && (
        <section className="pledgeAlerts" aria-label="Pledge budgets">
          {short.map((pledge) => (
            <div key={pledge.commitment_id}>
              <h3>{pledge.offer_title ?? "All your rewards"}</h3>
              <BudgetFlag pledge={pledge} />
            </div>
          ))}
        </section>
      )}
      <EndingNotice pledges={pledges} />
    </>
  );
}

/** The pledge on one offer in Manage offers. Never shows given amounts. */
export function OfferPledge({ pledge }: { pledge: PartnerPledge }) {
  return (
    <div className="offerPledge">
      <GivesBackBadge />
      <p className="pledgeLine">
        Shelter donation to {pledge.recipient_name}: {pledgeSummary(pledge)}
      </p>
      <p className="pledgeLine">{pledgeBudgetLine(pledge)}</p>
      <BudgetFlag pledge={pledge} />
      <p className="pledgeLine">{pledgeStatusLine}</p>
    </div>
  );
}

/** The pledge that applies to one offer: its own, else a business-wide one. */
export function pledgeForOffer(pledges: PartnerPledge[], offerId: string) {
  return (
    pledges.find((p) => p.offer_id === offerId) ??
    pledges.find((p) => p.offer_id === null)
  );
}
