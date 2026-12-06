import { useState } from "react";
import { Link } from "react-router-dom";
import {
  businessCatalogPath,
  marketSideNames,
  type MarketSide,
} from "../lib/business-catalog";
import {
  canConvertOffer,
  currentOfferVersion,
  type ManagedOffer,
} from "../lib/managed-offers";
import { supabase } from "../lib/supabase";
import { MediaUpload } from "./MediaUpload";

export function BusinessOfferActions({
  offer,
  organizationId,
  activeSides,
  canWrite,
  busy,
  open,
  revise,
  changeStatus,
  convert,
}: {
  offer: ManagedOffer;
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
  convert: (side: MarketSide) => void;
}) {
  const [marketSide, setMarketSide] = useState<MarketSide | "">("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [image, setImage] = useState(offer.image_path ?? "");
  const current = currentOfferVersion(offer);
  const draft = offer.versions.find((version) => version.status === "draft");
  const side = offer.side;
  const title =
    current?.title || draft?.title || offer.title || "Untitled offer";

  if (!side) {
    if (!canWrite || !canConvertOffer(offer)) return null;
    return (
      <li className="panel structuredOfferPanel">
        <h3>{title}</h3>
        <details>
          <summary>Move {title} to the new offer format</summary>
          <p>
            Keep this offer’s link, cover photo and claim history. A live offer
            pauses until you publish its structured replacement.
          </p>
          {activeSides.length ? (
            <form
              className="structuredOfferPanel"
              onSubmit={(event) => {
                event.preventDefault();
                if (marketSide && activeSides.includes(marketSide))
                  convert(marketSide);
              }}
            >
              <label>
                Market side for {title}
                <select
                  required
                  value={marketSide}
                  onChange={(event) =>
                    setMarketSide(event.target.value as MarketSide | "")
                  }
                >
                  <option value="">Choose a market side</option>
                  {activeSides.map((activeSide) => (
                    <option key={activeSide} value={activeSide}>
                      {marketSideNames[activeSide]}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn" disabled={busy || !marketSide}>
                Move to the new offer format
              </button>
            </form>
          ) : (
            <Link to={businessCatalogPath}>
              Activate a market side to move this offer
            </Link>
          )}
        </details>
      </li>
    );
  }

  const ended = offer.status === "expired";
  const published = current && current.status !== "draft";
  const canUseSide = activeSides.includes(side);
  const statusAction =
    offer.status === "active"
      ? "pause"
      : offer.status === "suspended"
        ? "resume"
        : null;
  return (
    <li className="panel structuredOfferPanel">
      <h3>{title}</h3>
      <p>
        {marketSideNames[side]} ·{" "}
        {ended ? "Ended" : published ? current.status : "Draft"}
      </p>
      <div className="managedOfferButtons">
        {draft && !ended && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy}
            onClick={() => open(canWrite ? "edit" : "view", draft.id, side)}
          >
            {canWrite ? "Edit draft" : "Preview draft"} {draft.title || title}
          </button>
        )}
        {published && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy}
            onClick={() => open("view", current.id, side)}
          >
            View offer {current.title}
          </button>
        )}
        {canWrite && published && !draft && !ended && canUseSide && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy}
            onClick={() => revise(side)}
          >
            Start revision
          </button>
        )}
        {canWrite && canUseSide && (draft || current) && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy}
            onClick={() => {
              const version = draft ?? current;
              if (version) open("duplicate", version.id, side);
            }}
          >
            Duplicate as draft
          </button>
        )}
        {canWrite && statusAction && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy || (statusAction === "resume" && !canUseSide)}
            onClick={() => changeStatus(statusAction)}
          >
            {statusAction === "pause" ? "Pause offer" : "Resume offer"}
          </button>
        )}
        {canWrite && !ended && !confirmEnd && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy}
            onClick={() => setConfirmEnd(true)}
          >
            End offer
          </button>
        )}
      </div>
      {canWrite && !ended && confirmEnd && (
        <div
          role="group"
          aria-label={`Confirm ending ${title}`}
          className="structuredOfferPanel"
        >
          <p>Ending this offer is final.</p>
          <div className="managedOfferButtons">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => changeStatus("end")}
            >
              Confirm end offer
            </button>
            <button
              type="button"
              className="btn quiet"
              disabled={busy}
              onClick={() => setConfirmEnd(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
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
    </li>
  );
}
