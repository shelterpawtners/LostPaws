import { Badge, type BadgeTone } from "../../design/ui";
import { mediaPublicUrl } from "../../lib/offer-media";
import { supabase } from "../../lib/supabase";
import {
  benefitDescription,
  type PublicBenefit,
} from "../../lib/structured-offer";
import { requestDate } from "../requests/OrganizationAccessRequests";
import { Facts, type Choice } from "../workspace";

export const offerStateText = {
  draft: "Draft",
  in_review: "Held for review",
  sent_back: "Sent back",
  scheduled: "Scheduled",
  live: "Live",
  paused: "Paused by business",
  on_hold: "On hold",
  ended: "Ended",
} as const;
export type OfferState = keyof typeof offerStateText;

const tones: Record<OfferState, BadgeTone> = {
  draft: "neutral",
  in_review: "warning",
  sent_back: "warning",
  scheduled: "info",
  live: "success",
  paused: "neutral",
  on_hold: "danger",
  ended: "neutral",
};

/** One row of platform_offers. */
export type AdminOffer = {
  offer_id: string;
  organization_id: string;
  business_name: string;
  organization_status: string;
  title: string;
  state: OfferState;
  starts_at: string | null;
  ends_at: string | null;
  published_at: string | null;
  hold_reason: string | null;
  held_at: string | null;
  held_by_name: string | null;
  review_hold_id: string | null;
  claimed_count: number;
  redeemed_count: number;
  remaining_count: number | null;
  summary: string | null;
  details: string | null;
  terms: string | null;
  redemption_instructions: string | null;
  disclosure: string | null;
  destination_url: string | null;
  image_path: string | null;
  scope_names: string[] | null;
  standard_benefit: PublicBenefit | null;
  certified_benefit: PublicBenefit | null;
  created_at: string;
};

export const offerBadge = (offer: AdminOffer) => (
  <Badge tone={tones[offer.state]}>{offerStateText[offer.state]}</Badge>
);

/** The offer itself, as a Guardian would read it, and why it is stopped. */
export function OfferDetails({ offer }: { offer: AdminOffer }) {
  const image = mediaPublicUrl(offer.image_path);
  const benefit = (value: PublicBenefit | null) =>
    value ? benefitDescription(value) : null;
  return (
    <>
      {offer.hold_reason && (
        <Facts
          items={[
            ["Hold reason", offer.hold_reason],
            ["Held by", offer.held_by_name],
            ["Held on", offer.held_at && requestDate(offer.held_at)],
          ]}
        />
      )}
      {image && <img className="crmOfferImage" src={image} alt="" />}
      {offer.summary && <p>{offer.summary}</p>}
      <Facts
        items={[
          ["Any pet", benefit(offer.standard_benefit)],
          ["Certified shelter pet", benefit(offer.certified_benefit)],
          ["Covers", offer.scope_names?.join(", ")],
          ["Details", offer.details],
          ["Terms", offer.terms],
          ["How to redeem", offer.redemption_instructions],
          ["Disclosure", offer.disclosure],
          // Shown as text: the reviewer decides whether to open it.
          ["Offer link", offer.destination_url],
        ]}
      />
    </>
  );
}

export function offerFacts(offer: AdminOffer) {
  return (
    <Facts
      items={[
        ["Business", offer.business_name],
        ["Starts", offer.starts_at && requestDate(offer.starts_at)],
        ["Ends", offer.ends_at ? requestDate(offer.ends_at) : "No end date"],
        [
          "First published",
          offer.published_at && requestDate(offer.published_at),
        ],
        ["Claimed", String(offer.claimed_count)],
        ["Redeemed", String(offer.redeemed_count)],
        [
          "Left",
          offer.remaining_count != null && String(offer.remaining_count),
        ],
      ]}
    />
  );
}

/** Review a held change, then hold or release the offer. */
export function offerChoices(offer: AdminOffer): Choice[] {
  const { title, review_hold_id: review } = offer;
  const decide = (decision: string) => (reason: string) =>
    supabase!.rpc("platform_review_held_offer", {
      p_hold_id: review,
      p_decision: decision,
      p_reason: reason,
    });
  const hold = (name: string) => (reason: string) =>
    supabase!.rpc(name, { p_offer_id: offer.offer_id, p_reason: reason });
  const choices: Choice[] = [];
  if (review)
    choices.push(
      {
        id: "approve",
        label: "Approve and publish",
        title: `Approve “${title}”`,
        effect: "Guardians can see and claim it right away.",
        variant: "save",
        run: decide("approve"),
        done: `“${title}” is approved.`,
      },
      {
        id: "reject",
        label: "Send back",
        title: `Send “${title}” back`,
        effect: "The business sees your reason and can change the offer.",
        variant: "cancel",
        run: decide("reject"),
        done: `“${title}” went back to the business.`,
      },
    );
  if (offer.state === "on_hold")
    choices.push({
      id: "release",
      label: "Release hold",
      title: `Release the hold on “${title}”`,
      effect: "It goes back to how it was before the hold.",
      variant: "save",
      run: hold("platform_release_offer_hold"),
      done: `The hold on “${title}” is released.`,
    });
  else if (["live", "scheduled", "paused"].includes(offer.state))
    choices.push({
      id: "hold",
      label: "Put on hold",
      title: `Put “${title}” on hold`,
      effect:
        "No new claims. Codes already given out keep working. The business sees your reason and cannot resume it.",
      variant: "cancel",
      run: hold("platform_hold_offer"),
      done: `“${title}” is on hold.`,
    });
  return choices;
}
