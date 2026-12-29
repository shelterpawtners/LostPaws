import { useState } from "react";
import type { MarketSide } from "../../lib/business-catalog";
import { mediaPublicUrl } from "../../lib/offer-media";
import { BusinessLogoMark } from "./BusinessIdentity";
import "./offer-media.css";

type Props = {
  name: string;
  logoPath?: string | null;
  photoPath?: string | null;
  side: MarketSide;
};

/**
 * The picture at the top of an offer: the business's uploaded photo with its
 * logo on a plate, or, with no usable photo, the logo (or initials) alone on a
 * tint of the offer's market side. The plate is decorative because the
 * business name is printed beside it.
 */
export function OfferMedia(props: Props) {
  return <OfferMediaFrame key={props.photoPath} {...props} />;
}

function OfferMediaFrame({ name, logoPath, photoPath, side }: Props) {
  const [failed, setFailed] = useState(false);
  const photo = failed ? "" : mediaPublicUrl(photoPath);
  return (
    <div
      className={
        "offerMedia " + (photo ? "offerMediaPhoto" : "offerMediaFallback")
      }
      data-side={side}
    >
      {photo && (
        <img
          className="marketOfferPhoto"
          src={photo}
          alt={"Offer photo from " + name}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
      <span className="spBizTile offerLogoPlate" aria-hidden="true">
        <BusinessLogoMark name={name} logoPath={logoPath} />
      </span>
    </div>
  );
}
