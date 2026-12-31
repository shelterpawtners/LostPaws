import { Badge, Button, Card, Notice } from "../design/ui";
import type { BadgeTone } from "../design/ui/Badge";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { marketSideNames, type MarketSide } from "../lib/business-catalog";
import { currentOfferVersion, type ManagedOffer } from "../lib/managed-offers";
import { supabase } from "../lib/supabase";
import { OfferHistory } from "./OfferHistory";
import { MediaUpload } from "./MediaUpload";
import { OfferMedia } from "./marketplace/OfferMedia";
import { OfferPledge } from "./giving/PartnerPledges";
import { OfferPledgeDialog } from "./giving/OfferPledgeDialog";
import { givingCommitmentsEnabled, type PartnerPledge } from "../lib/giveback";
import { certifiedOnlyLabel, pledgeRequired } from "../lib/structured-offer";
import { appliedClaimLimits, remainingLabel } from "../lib/offer-claim-limits";

const endDate = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

function ConfirmOfferAction({
  action,
  title,
  busy,
  onConfirm,
}: {
  action: "pause" | "end";
  title: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const descriptionId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pausing = action === "pause";

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className={pausing ? undefined : "managedOfferEnd"}
        disabled={busy}
        aria-haspopup="dialog"
        onClick={(event) => {
          trigger.current = event.currentTarget;
          dialog.current?.showModal();
        }}
      >
        {pausing ? "Pause offer" : "End offer"}
      </Button>
      <dialog
        ref={dialog}
        aria-label={`Confirm ${pausing ? "pausing" : "ending"} ${title}`}
        aria-describedby={descriptionId}
        className="managedOfferConfirm m-auto w-full max-w-sm"
        onClose={() => trigger.current?.focus()}
      >
        <p id={descriptionId}>
          {pausing
            ? "Guardians cannot claim this offer while it is paused. You can resume it later."
            : "Ending this offer is final."}
        </p>
        <div className="managedOfferButtons">
          <Button variant="cancel" onClick={() => dialog.current?.close()}>
            Cancel
          </Button>
          <Button
            variant="publish"
            disabled={busy}
            onClick={() => {
              dialog.current?.close();
              onConfirm();
            }}
          >
            {pausing ? "Confirm pause offer" : "Confirm end offer"}
          </Button>
        </div>
      </dialog>
    </>
  );
}

export function BusinessOfferActions({
  offer,
  organizationId,
  businessName,
  activeSides,
  canWrite,
  busy,
  open,
  revise,
  changeStatus,
  pledge,
  pledgeMissing = false,
  onPledged,
}: {
  offer: ManagedOffer;
  /** The shelter donation pledge on this offer, when giving is on (issue 583). */
  pledge?: PartnerPledge;
  /** Pledges were read and none covers this offer (issue 607). */
  pledgeMissing?: boolean;
  onPledged?: () => void;
  organizationId: string;
  businessName: string;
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
  const [image, setImage] = useState(offer.image_path ?? "");
  const [logo, setLogo] = useState<string | null>(null);

  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 640px)");
    const sync = () => setExpanded(wide.matches);
    sync();
    wide.addEventListener("change", sync);
    return () => wide.removeEventListener("change", sync);
  }, []);

  async function loadLogo() {
    if (!supabase) return;
    const { data } = await supabase
      .from("organizations")
      .select("logo_path")
      .eq("id", organizationId)
      .maybeSingle();
    setLogo(data?.logo_path ?? null);
  }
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
  // The live version's terms; a draft's until something is published.
  const terms = live ?? draft ?? current;
  const limits = appliedClaimLimits(
    {
      per_guardian_limit: terms?.per_user_limit ?? null,
      per_pet_limit: terms?.per_pet_limit ?? null,
    },
    side,
  );
  const total = terms?.availability_limit ?? null;
  const counts = published ? offer.counts : undefined;
  const remaining = remainingLabel({
    remaining_quantity: counts?.remaining,
    availability_limit: total,
  });
  const canRevise =
    canWrite &&
    published &&
    !draft &&
    (offer.status === "active" || offer.status === "suspended") &&
    canUseSide;
  const hasEditor = (draft && !ended) || canRevise;
  const hasDetails =
    published ||
    (canWrite && !ended) ||
    (!ended && pledge) ||
    terms?.reward_form === "certified_only" ||
    limits.per_guardian_limit != null ||
    limits.per_pet_limit != null ||
    total != null;
  const needsPledge = pledgeMissing && !!published && !ended;
  const pledgeButton = givingCommitmentsEnabled &&
    canWrite &&
    published &&
    !ended && (
      <OfferPledgeDialog
        offerId={offer.id}
        offerTitle={title}
        organizationId={organizationId}
        businessName={businessName}
        running={!!pledge}
        disabled={busy}
        onSaved={onPledged}
      />
    );
  const viewButton = published && (
    <Button
      type="button"
      variant={hasEditor ? "ghost" : "secondary"}
      disabled={busy}
      aria-label={"View offer " + current.title}
      onClick={() => open("view", current.id, side)}
    >
      View offer
    </Button>
  );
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
        {endText && <span>{endText}</span>}
        {counts && (
          <span>{counts.claimed.toLocaleString("en-US")} claimed</span>
        )}
        {counts && <span>{counts.redeemed.toLocaleString("en-US")} used</span>}
        {remaining && <span>{remaining}</span>}
        {/* Details starts closed on phones, so the warning sits here instead.
            CSS shows exactly one of the two copies at any width. */}
        {draft && published && !ended && (
          <Badge className="managedOfferUnpublishedPhone" tone="warning">
            Unpublished changes
          </Badge>
        )}
      </div>
      {needsPledge && (
        <Notice tone="warning" role="note">
          <p>{pledgeRequired}</p>
          {pledgeButton}
        </Notice>
      )}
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
        {!hasEditor && viewButton}
        {hasDetails && (
          <Button
            type="button"
            variant="ghost"
            aria-expanded={expanded}
            aria-controls={detailsId}
            aria-label={"Details for " + title}
            onClick={() => setExpanded(!expanded)}
          >
            Details
            {expanded ? (
              <ChevronUp aria-hidden="true" />
            ) : (
              <ChevronDown aria-hidden="true" />
            )}
          </Button>
        )}
      </div>
      {hasDetails && (
        <div id={detailsId} className="managedOfferDetails" hidden={!expanded}>
          <div className="managedOfferFacts">
            {live && <span>Live version {live.version_number}</span>}
            {terms?.reward_form === "certified_only" && (
              <span>{certifiedOnlyLabel}</span>
            )}
            {limits.per_guardian_limit != null && (
              <span>Limit per Guardian: {limits.per_guardian_limit}</span>
            )}
            {limits.per_pet_limit != null && (
              <span>Limit per pet: {limits.per_pet_limit}</span>
            )}
            {total != null && <span>Total limit: {total}</span>}
            {draft && published && !ended && (
              <Badge className="managedOfferUnpublishedWide" tone="warning">
                Unpublished changes
              </Badge>
            )}
          </div>
          {pledge && !ended && <OfferPledge pledge={pledge} />}
          <div className="managedOfferButtons">
            {hasEditor && viewButton}
            {!needsPledge && pledgeButton}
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
            {canWrite && statusAction === "pause" && (
              <ConfirmOfferAction
                action="pause"
                title={title}
                busy={busy}
                onConfirm={() => changeStatus("pause")}
              />
            )}
            {canWrite && statusAction === "resume" && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy || !canUseSide}
                onClick={() => changeStatus("resume")}
              >
                Resume offer
              </Button>
            )}
            {canWrite && !ended && (
              <ConfirmOfferAction
                action="end"
                title={title}
                busy={busy}
                onConfirm={() => changeStatus("end")}
              />
            )}
          </div>
          <div className="managedOfferMore">
            {canWrite && !!counts?.claimed && (
              <Link to="/redeem#claimed-offers">See claimed offers</Link>
            )}
            {published && <OfferHistory offerId={offer.id} />}
            {canWrite && !ended && (
              <details
                onToggle={(event) => {
                  if (event.currentTarget.open) void loadLogo();
                }}
              >
                <summary>Cover photo for {title}</summary>
                <figure className="managedOfferPreview">
                  <OfferMedia
                    name={businessName}
                    logoPath={logo}
                    photoPath={image}
                    side={side}
                  />
                  <figcaption>
                    How {businessName} appears at the top of this offer
                  </figcaption>
                </figure>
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
        </div>
      )}
    </Card>
  );
}
