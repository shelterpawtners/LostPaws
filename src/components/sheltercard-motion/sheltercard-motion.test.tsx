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
