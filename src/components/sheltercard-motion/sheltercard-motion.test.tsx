import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CardDepth,
  nextPunch,
  punchAnnouncement,
  PunchMoment,
  SAMPLE_EDITION,
  SAMPLE_OFFERS,
  ShelterCardFolio,
} from "./index";
import { RubyExampleCard } from "./RubyExampleCard";
import {
  COMMUNITY_SAMPLE_OFFERS,
  RUBY_OFFERS,
  RUBY_PHOTO,
  rubyCard,
} from "./ruby";

describe("ShelterCARD motion helpers", () => {
  it("finds the next punch and marks every fifth as a milestone", () => {
    expect(nextPunch(0)).toMatchObject({ index: 0, milestone: false });
    expect(nextPunch(4)).toMatchObject({ index: 4, milestone: true });
    expect(nextPunch(9)).toMatchObject({ index: 9, milestone: true });
    expect(nextPunch(10)).toMatchObject({ index: 0, newCard: true });
  });

  it("announces the punch in words, with the card number after the first card", () => {
    expect(punchAnnouncement(3)).toBe("Offer redeemed. Punch 3 of 10.");
    expect(punchAnnouncement(5)).toBe(
      "Offer redeemed. Punch 5 of 10. Milestone reached.",
    );
    expect(punchAnnouncement(12)).toBe(
      "Offer redeemed. Punch 2 of 10 on card 2.",
    );
  });
});

describe("ShelterCARD motion pieces", () => {
  it("renders the card as the booklet cover, closed, with the edition line", () => {
    const html = renderToStaticMarkup(<ShelterCardFolio redeemed={4} />);
    expect(html).toContain("scmFolio__cover");
    expect(html).toContain("Lift the card to see offers");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(SAMPLE_EDITION);
    // Two offers per page, so four sample offers make two pages.
    expect(html.match(/scmBooklet__page/g)).toHaveLength(
      SAMPLE_OFFERS.length / 2,
    );
    expect(html).toContain("Page 2 of 2");
  });

  it("takes a different edition line for a monthly booklet", () => {
    const html = renderToStaticMarkup(
      <ShelterCardFolio edition="New offers this month" />,
    );
    expect(html).toContain("New offers this month");
  });

  it("renders the punch strip and the 3D card without retired terms", () => {
    const html =
      renderToStaticMarkup(<PunchMoment redeemed={3} />) +
      renderToStaticMarkup(<CardDepth />);
    expect(html).toContain("Redeem a sample offer");
    expect(html).not.toMatch(/passport|pawsport|petport|stamp/i);
  });
});

describe("Ruby's community edition card", () => {
  it("names the edition and the local shelter without claiming an adoption", () => {
    const card = rubyCard({
      community: "Royal Oak",
      shelter: "Royal Oak Animal Shelter",
    });
    expect(card.status).toBe("pending");
    expect(card.edition).toEqual({
      label: "Royal Oak edition",
      shelter: "Royal Oak Animal Shelter",
      shelterInitials: "RO",
    });
    const html = renderToStaticMarkup(
      <ShelterCardFolio
        card={card}
        redeemed={card.redeemed}
        offers={COMMUNITY_SAMPLE_OFFERS}
        tilt
      />,
    );
    expect(html).toContain("Royal Oak edition");
    expect(html).toContain("Local shelter");
    expect(html).not.toContain("Adopted from");
    expect(html).not.toContain("Certified Adopted Shelter Pet");
    expect(html).toContain("Ruby’s ShelterCARD and offer booklet");
    expect(html).toContain("3 of 10 punches");
  });

  it("shows Ruby's photo on the back of the card", () => {
    const card = rubyCard({
      community: "Royal Oak",
      shelter: "Royal Oak Animal Shelter",
      photoSrc: RUBY_PHOTO,
    });
    const html = renderToStaticMarkup(
      <ShelterCardFolio card={card} redeemed={card.redeemed} />,
    );
    expect(html).toContain(`src="${RUBY_PHOTO}"`);
    expect(html).toContain('alt="Photo of Ruby"');
    expect(html).not.toContain("scBack__photo--empty");
  });

  it("says where Ruby came from and names no adoption shelter", () => {
    const card = rubyCard({
      community: "Detroit",
      shelter: "Michigan Humane",
    });
    expect(card.petLine).toBe("Pit bull and coonhound mix, 11 years");
    expect(card.origin).toBe("Rescued in Detroit");
    expect(card.shelter).toBeUndefined();
    expect(card.status).toBe("pending");
    const html = renderToStaticMarkup(
      <ShelterCardFolio card={card} redeemed={card.redeemed} />,
    );
    expect(html).toContain("Rescued in Detroit");
    expect(html).not.toContain("Adopted from");
    expect(html.toLowerCase()).not.toContain("demo");
  });

  it("shows Ruby's personalized offer, give-back and example caption", () => {
    const html = renderToStaticMarkup(<RubyExampleCard />);
    expect(RUBY_OFFERS[0].fit).toBe("Fits Ruby’s diet");
    expect(html).toContain("Fits Ruby’s diet");
    expect(html).toContain("3% crude fat or less");
    expect(html).toContain(
      "Sample give-back to Royal Oak Animal Shelter: <strong",
    );
    expect(html).toContain("$3.00");
    expect(html).toContain(
      "Example ShelterCARD. The offers shown are samples.",
    );
    expect(html).toContain("scmRuby--light");
    expect(html.match(/scmOffer__fit/g)).toHaveLength(1);
    const bare = renderToStaticMarkup(
      <RubyExampleCard tone="dark" caption={false} />,
    );
    expect(bare).not.toContain("Example ShelterCARD.");
    expect(bare).toContain("scmRuby--dark");
  });

  it("puts an edition's shelter logo on the front when one is given", () => {
    const card = rubyCard({
      community: "Royal Oak",
      shelter: "Royal Oak Animal Shelter",
    });
    const withLogo = {
      ...card,
      edition: { ...card.edition!, shelterLogoSrc: "/images/logo.png" },
    };
    const html = renderToStaticMarkup(
      <ShelterCardFolio card={withLogo} redeemed={card.redeemed} />,
    );
    expect(html).toContain('src="/images/logo.png"');
    const plain = renderToStaticMarkup(
      <ShelterCardFolio card={card} redeemed={card.redeemed} />,
    );
    expect(plain).not.toContain("/images/logo.png");
    expect(plain).toContain(">RO<");
  });

  it("keeps the sample card as it was when no card is passed", () => {
    const html = renderToStaticMarkup(<ShelterCardFolio redeemed={4} />);
    expect(html).toContain("Adopted from");
    expect(html).not.toContain("scmFolio--tilt");
  });
});
