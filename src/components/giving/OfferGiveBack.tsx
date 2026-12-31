import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HandHeart } from "lucide-react";
import { Badge } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { directoryListingPath } from "../DirectoryListingDetail";
import {
  giveBackDisclosure,
  giveBackHeadline,
  givingCommitmentsEnabled,
  giveBackInvitationShort,
  givingFirstNotice,
} from "../../lib/giveback";
import "./Giving.css";

type Row = {
  partner_name: string;
  amount_minor: number;
  monthly_cap_minor: number;
  starts_on: string;
  ends_on: string;
  /** null when the Guardian picks. */
  recipient_name: string | null;
  recipient_designation: string | null;
  giving_partner_name: string;
  /** The recipient's public listing, when it has one (GB-3, issue 695). */
  recipient_listing_id?: string | null;
};

export type OfferGiveBackView = {
  headline: string;
  /** The shelter or rescue that receives the gift, and its public page. */
  recipient: { name: string | null; path: string | null };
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
    recipient: {
      name: row.recipient_name,
      path: row.recipient_listing_id
        ? directoryListingPath(row.recipient_listing_id)
        : null,
    },
    disclosure: giveBackDisclosure(facts),
  };
}

/**
 * The give-back for one offer, or null. Always null while
 * givingCommitmentsEnabled is off, so callers keep "Donations coming soon".
 * The Offer Rewards Book can pass the result to its coupon (see issue 610).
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
      {view.recipient.path ? (
        <p className="offerGiveBackShelter">
          <Link to={view.recipient.path}>
            Meet {view.recipient.name}, this reward’s backup shelter or rescue
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export function OfferGiveBack({ offerId }: { offerId: string }) {
  const view = useOfferGiveBack(offerId);
  return view ? <OfferGiveBackBlock view={view} /> : null;
}

/**
 * Which of these offers give back now (issue 583): one batched read for the
 * badge and the disclosed giving-first placement. Always empty while
 * givingCommitmentsEnabled is off.
 */
export function useGivingBackOfferIds(offerIds: readonly string[]) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const key = [...offerIds].sort().join(",");
  useEffect(() => {
    setIds(new Set());
    if (!givingCommitmentsEnabled || !key || !supabase) return;
    let current = true;
    void supabase
      .rpc("public_giving_back_offer_ids", { p_offer_ids: key.split(",") })
      .then(({ data, error }) => {
        if (!current || error || !Array.isArray(data)) return;
        setIds(
          new Set((data as { offer_id: string }[]).map((row) => row.offer_id)),
        );
      });
    return () => {
      current = false;
    };
  }, [key]);
  return ids;
}

/** The "Gives back" badge: a word and an icon, never colour alone. */
export function GivesBackBadge() {
  return (
    <Badge tone="success" className="givesBackBadge">
      <HandHeart aria-hidden="true" /> Gives back
    </Badge>
  );
}

/** Shown wherever giving offers are placed first, so the order is disclosed. */
export function GivingFirstNotice() {
  return (
    <p className="givingFirstNotice">
      <HandHeart aria-hidden="true" /> {giveBackInvitationShort}{" "}
      {givingFirstNotice}
    </p>
  );
}
