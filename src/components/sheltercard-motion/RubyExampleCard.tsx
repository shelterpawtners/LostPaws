/**
 * Ruby's example ShelterCARD, ready to drop into any page (owner asks
 * 2026-12-17): her edition card as the cover of her Book of offers, with her
 * photo, one personalized offer, a sample give-back counter and, beside the
 * card, one small "Example ShelterCARD" caption. The card itself carries no
 * demo wording.
 *
 * Remove the caption everywhere by setting EXAMPLE_CAPTION to null once the
 * shelter agrees to a partnership and the offers are real.
 */
import { ShelterCardFolio } from "./ShelterCardFolio";
import {
  RUBY_NAME,
  RUBY_OFFERS,
  RUBY_PHOTO,
  rubyCard,
  rubyGiveBack,
} from "./ruby";

export const EXAMPLE_CAPTION: string | null =
  "Example ShelterCARD. The offers shown are samples.";

/** Ruby isn't a verified adoption, so her QR explains the card instead. */
function rubyQrUrl() {
  const origin =
    typeof window === "undefined"
      ? "https://shelterpawtners.com"
      : window.location.origin;
  return `${origin}${import.meta.env.BASE_URL}sheltercard`;
}

export function RubyExampleCard({
  community = "Royal Oak",
  shelter = "Royal Oak Animal Shelter",
  tone = "light",
  caption = true,
  className,
}: {
  /** The edition's community, "Royal Oak". */
  community?: string;
  /** The community's shelter, named on the card. */
  shelter?: string;
  /** The section behind the card: "light" or "dark". */
  tone?: "light" | "dark";
  /** Show the example caption (when EXAMPLE_CAPTION is set). */
  caption?: boolean;
  className?: string;
}) {
  const card = rubyCard({ community, shelter, photoSrc: RUBY_PHOTO });
  const cls = ["scmRuby", `scmRuby--${tone}`, className]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cls}>
      <ShelterCardFolio
        card={card}
        redeemed={card.redeemed}
        offers={RUBY_OFFERS}
        note="Sample offers. Terms vary by business."
        tilt
        qr={{ value: rubyQrUrl(), text: "Scan to see how it works" }}
        giveBack={rubyGiveBack(shelter, card.redeemed)}
        label={`${RUBY_NAME}’s ${community} edition ShelterCARD and Book of offers`}
      />
      {caption && EXAMPLE_CAPTION && (
        <p className="scmRuby__caption">{EXAMPLE_CAPTION}</p>
      )}
    </div>
  );
}
