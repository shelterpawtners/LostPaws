import { Badge, Button, Card } from "../design/ui";
import type { BadgeTone } from "../design/ui/Badge";
import { useState } from "react";
import { marketSideNames, type MarketSide } from "../lib/business-catalog";
import { currentOfferVersion, type ManagedOffer } from "../lib/managed-offers";
import { supabase } from "../lib/supabase";
import { OfferHistory } from "./OfferHistory";
import { MediaUpload } from "./MediaUpload";
import { OfferPledge } from "./giving/PartnerPledges";
import type { PartnerPledge } from "../lib/giveback";

const endDate = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

export function BusinessOfferActions({
  offer,
  organizationId,
  activeSides,
  canWrite,
  busy,
  open,
  revise,
  changeStatus,
  pledge,
}: {
  offer: ManagedOffer;
  /** The shelter donation pledge on this offer, when giving is on (issue 583). */
  pledge?: PartnerPledge;
  organizationId: string;
  activeSides: MarketSide[];
  canWrite: boolean;
  busy: boolean;
  open: (
    kind: "edit" | "view" | "duplicate",
    versionId: string,
    side: MarketSide,
  ) => void;
  revise: (side: MarketSide) => void;
  changeStatus: (action: "pause" | "resume" | "end") => void;
}) {
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [image, setImage] = useState(offer.image_path ?? "");
  const current = currentOfferVersion(offer);
  const draft = offer.versions.find((version) => version.status === "draft");
  const side = offer.side;
  const title =
    current?.title || draft?.title || offer.title || "Untitled offer";

  const ended = offer.status === "expired";
  const published = current && current.status !== "draft";
  const canUseSide = activeSides.includes(side);
  const statusAction =
    offer.status === "active"
      ? "pause"
      : offer.status === "suspended"
        ? "resume"
        : null;
  const status: { label: string; tone: BadgeTone } = ended
    ? { label: "Ended", tone: "neutral" }
    : !published
      ? { label: "Draft", tone: "brand" }
      : offer.status === "suspended"
        ? { label: "Paused", tone: "warning" }
        : current.status === "scheduled"
          ? { label: "Scheduled", tone: "info" }
          : { label: "Live", tone: "success" };
  const live = published ? current : undefined;
  const endText = live
    ? live.ends_at
      ? "Ends " + endDate.format(new Date(live.ends_at))
      : "No expiration"
    : draft?.ends_at
      ? "Ends " + endDate.format(new Date(draft.ends_at))
      : null;
  const canRevise =
    canWrite &&
    published &&
    !draft &&
    (offer.status === "active" || offer.status === "suspended") &&
    canUseSide;
  return (
    <Card as="li" className="structuredOfferPanel managedOfferCard">
      <div className="managedOfferHeader">
        <h3>{title}</h3>
        <Badge className="managedOfferStatus" tone={status.tone}>
          {status.label}
        </Badge>
      </div>
      <div className="managedOfferFacts">
        <span>{marketSideNames[side]}</span>
        {live && <span>Live version {live.version_number}</span>}
        {endText && <span>{endText}</span>}
        {draft && published && !ended && (
          <Badge tone="warning">Unpublished changes</Badge>
        )}
      </div>
      {pledge && !ended && <OfferPledge pledge={pledge} />}
      <div className="managedOfferButtons">
        {draft && !ended && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            aria-label={
              (canWrite ? "Edit draft " : "Preview draft ") +
              (draft.title || title)
            }
            onClick={() => open(canWrite ? "edit" : "view", draft.id, side)}
          >
            {canWrite ? "Edit draft" : "Preview draft"}
          </Button>
        )}
        {canRevise && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => revise(side)}
          >
            Edit offer
          </Button>
        )}
        {published && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            aria-label={"View offer " + current.title}
            onClick={() => open("view", current.id, side)}
          >
            View offer
          </Button>
        )}
        {canWrite && canUseSide && (draft || current) && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              const version = draft ?? current;
              if (version) open("duplicate", version.id, side);
            }}
          >
            Duplicate as draft
          </Button>
        )}
        {canWrite && statusAction && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy || (statusAction === "resume" && !canUseSide)}
            onClick={() => changeStatus(statusAction)}
          >
            {statusAction === "pause" ? "Pause offer" : "Resume offer"}
          </Button>
        )}
        {canWrite && !ended && !confirmEnd && (
          <Button
            type="button"
            variant="secondary"
            className="managedOfferEnd"
            disabled={busy}
            onClick={() => setConfirmEnd(true)}
          >
            End offer
          </Button>
        )}
      </div>
      {canWrite && !ended && confirmEnd && (
        <div
          role="group"
          aria-label={`Confirm ending ${title}`}
          className="structuredOfferPanel managedOfferConfirm"
        >
          <p>Ending this offer is final.</p>
          <div className="managedOfferButtons">
            <Button
              variant="cancel"
              type="button"
              disabled={busy}
              onClick={() => setConfirmEnd(false)}
            >
              Cancel
            </Button>
            <Button
              variant="publish"
              type="button"
              disabled={busy}
              onClick={() => changeStatus("end")}
            >
              Confirm end offer
            </Button>
          </div>
        </div>
      )}
      <div className="managedOfferMore">
        {published && <OfferHistory offerId={offer.id} />}
        {canWrite && !ended && (
          <details>
            <summary>Cover photo for {title}</summary>
            <label>
              Cover photo
              <MediaUpload
                ownerId={organizationId}
                recordId={offer.id}
                value={image}
                onChange={setImage}
                onPersist={async (path) => {
                  if (!supabase) return "Connection unavailable.";
                  const result = await supabase.rpc(
                    "set_partner_offer_image_path",
                    { p_offer_id: offer.id, p_image_path: path },
                  );
                  return result.error?.message ?? null;
                }}
              />
            </label>
          </details>
        )}
      </div>
    </Card>
  );
}
