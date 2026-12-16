import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import {
  giveBackDisclosure,
  giveBackHeadline,
  givingCommitmentsEnabled,
} from "../../lib/giveback";
import "./Giving.css";

type Row = {
  partner_name: string;
  amount_minor: number;
  monthly_cap_minor: number;
  starts_on: string;
  ends_on: string;
  recipient_name: string;
  recipient_designation: string | null;
  giving_partner_name: string;
};

export type OfferGiveBackView = {
  headline: string;
  disclosure: { lead: string; body: string; text: string };
};

/** Map one public_offer_giveback row to the 5A copy. */
export function offerGiveBackView(row: Row): OfferGiveBackView {
  const facts = {
    partnerName: row.partner_name,
    amountMinor: Number(row.amount_minor),
    monthlyCapMinor: Number(row.monthly_cap_minor),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    recipientName: row.recipient_name,
    recipientDesignation: row.recipient_designation,
    givingPartnerName: row.giving_partner_name,
  };
  return {
    headline: giveBackHeadline(facts),
    disclosure: giveBackDisclosure(facts),
  };
}

/**
 * The give-back for one offer, or null. Always null while
 * givingCommitmentsEnabled is off, so callers keep "Donations coming soon".
 * The ShelterCARD book can pass the result to its coupon (see issue 610).
 */
export function useOfferGiveBack(offerId: string | undefined) {
  const [view, setView] = useState<OfferGiveBackView | null>(null);
  useEffect(() => {
    setView(null);
    if (!givingCommitmentsEnabled || !offerId || !supabase) return;
    let current = true;
    void supabase
      .rpc("public_offer_giveback", { p_offer_id: offerId })
      .then(({ data, error }) => {
        const row = !error && Array.isArray(data) ? (data[0] as Row) : null;
        if (current) setView(row ? offerGiveBackView(row) : null);
      });
    return () => {
      current = false;
    };
  }, [offerId]);
  return view;
}

/** The "Gives back" block on an offer, with the full 5A disclosure before claiming. */
export function OfferGiveBackBlock({ view }: { view: OfferGiveBackView }) {
  return (
    <section className="offerGiveBack" aria-label="Gives back">
      <h3>Gives back</h3>
      <p>
        <strong>{view.disclosure.lead}</strong> {view.disclosure.body}
      </p>
    </section>
  );
}

export function OfferGiveBack({ offerId }: { offerId: string }) {
  const view = useOfferGiveBack(offerId);
  return view ? <OfferGiveBackBlock view={view} /> : null;
}
