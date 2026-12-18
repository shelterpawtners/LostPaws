/**
 * The community edition of the ShelterCARD front (owner ask 2026-12-17). One
 * template for every community page: the community's name, its local shelter
 * (logo once the shelter has registered and supplied one, initials until then),
 * the ShelterCARD lockup and what the community offers today. Built from the
 * same card faces as the Guardian card (sheltercard.css), so it scales as one
 * object from phone to desktop.
 */
import { BrandMark } from "../../design/ui";
import {
  offerCountLabel,
  type CommunityCardModel,
} from "../../lib/communities";
import { giveBackComingSoon } from "../../lib/giveback";
import "../sheltercard/sheltercard.css";
import "./community.css";

function offerLine(model: CommunityCardModel) {
  return model.offerCount === null
    ? "Local offers coming"
    : offerCountLabel(model.offerCount);
}

function giveBackLine(model: CommunityCardModel) {
  if (model.givesBackCount === null) return giveBackComingSoon;
  if (!model.shelterName) return "No shelter named yet";
  return model.givesBackCount === 0
    ? "No offers give back yet"
    : `${model.givesBackCount} ${model.givesBackCount === 1 ? "offer gives" : "offers give"} back`;
}

/** Screen readers get one sentence; the face itself is decorative. */
export function communityCardLabel(model: CommunityCardModel) {
  return [
    `ShelterCARD, ${model.community} community edition`,
    model.shelterName ? `Local shelter: ${model.shelterName}` : null,
    offerLine(model),
    giveBackLine(model),
  ]
    .filter(Boolean)
    .join(". ");
}

export function CommunityShelterCard({ model }: { model: CommunityCardModel }) {
  return (
    <div
      className="scFace ccCard"
      role="img"
      aria-label={`${communityCardLabel(model)}.`}
    >
      <div className="scFace__card scFront ccFront" aria-hidden="true">
        <div className="scFront__top">
          <p className="ccFront__community">
            <span className="ccFront__edition">Community edition</span>
            <span className="ccFront__name">{model.community}</span>
          </p>
          {model.shelterName && (
            <div className="scFront__from">
              <p className="scFront__fromText">
                Local shelter <strong>{model.shelterName}</strong>
              </p>
              {model.shelterLogoSrc ? (
                <img
                  className="scShelterBadge ccBadge"
                  src={model.shelterLogoSrc}
                  alt=""
                />
              ) : (
                <span className="scShelterBadge ccBadge">
                  {model.shelterInitials}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="scFront__mid">
          <p className="scLockup">
            <BrandMark className="scLockup__mark" size={104} />
            <span className="scLockup__word">
              <span className="scLockup__shelter">Shelter</span>
              <span className="scLockup__tag">CARD</span>
            </span>
          </p>
          <p className="scFront__line">
            <span>
              <strong>C</strong>ertified <strong>A</strong>doption{" "}
              <strong>R</strong>eward <strong>D</strong>iscounts
            </span>
          </p>
        </div>
        <div className="ccFront__stats">
          <span>
            {model.city}, {model.state}
          </span>
          <span>{offerLine(model)}</span>
          <span>{giveBackLine(model)}</span>
        </div>
      </div>
    </div>
  );
}
