import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  GiveBackFields,
  RecipientChoice,
  initialDonationState,
  suggestedCapMinor,
  withCap,
  type ShelterDonationState,
} from "./GiveBackStep";

const rocf = {
  id: "rocf",
  public_name: "Royal Oak Civic Foundation",
  designation: "for the Royal Oak Animal Shelter",
};
const off = initialDonationState("2026-12-01");
const on: ShelterDonationState = off;

function render(
  recipients: (typeof rocf)[] | null | undefined,
  state: ShelterDonationState = off,
) {
  return renderToStaticMarkup(
    <GiveBackFields
      businessName="Main Street Pet Supply"
      recipients={recipients}
      state={state}
      onChange={() => {}}
    />,
  );
}

describe("GiveBackFields", () => {
  it("still takes a pledge when no recipient has agreed or the list fails", () => {
    for (const recipients of [[], null]) {
      const html = render(recipients);
      expect(html).toContain("Shelter pledge");
      expect(html).toContain('name="giveTypical"');
      expect(html).toContain("Let the Guardian pick");
    }
    expect(render(null)).toContain("We couldn’t load the list");
  });

  it("is required: no switch to skip it", () => {
    const html = render([rocf]);
    expect(html).toContain(
      "Every offer carries a pledge to a shelter, $1 or more each time it is used.",
    );
    expect(html).not.toMatch(/type="checkbox"|optional|skipping/i);
  });

  it("offers a Hero pledge of $5 or 5%, whichever is more", () => {
    expect(render([rocf])).toContain("$5 or 5%, whichever is more");
    const hero = render([rocf], { ...on, typicalSale: "60", choice: "hero" });
    expect(hero).toContain("$5.00 per reward");
    expect(hero).toContain("This is a Hero Pawtner pledge");
    expect(render([rocf], { ...on, typicalSale: "150" })).toContain(
      "This is a Hero Pawtner pledge",
    );
    expect(render([rocf], { ...on, typicalSale: "60" })).not.toContain(
      "This is a Hero Pawtner pledge",
    );
  });

  it("explains the $1 minimum on a small sale", () => {
    expect(render([rocf], { ...on, typicalSale: "15" })).toContain(
      "5% of this sale is less than $1, so you pledge the $1 minimum.",
    );
  });

  it("shows the tiles with 5% suggested and preselected", () => {
    const html = render([rocf], { ...on, typicalSale: "60" });
    expect(html).toContain("$1.20 per reward");
    expect(html).toContain("$3.00 per reward");
    expect(html).toContain("$6.00 per reward");
    expect(html).toContain('checked="" value="500"');
    expect(html).toContain("Suggested");
    expect(html).toContain(
      '<option value="" selected="">Let the Guardian pick</option>',
    );
    expect(html).not.toContain("What Guardians will read");
  });

  it("builds the impact line from the business's own numbers", () => {
    const html = render([rocf], {
      ...on,
      typicalSale: "60",
      recipientId: "rocf",
      cap: "60",
    });
    expect(html).toContain(
      "At 20 rewards a month, about $60 a month pledged. It goes to the shelter on each pet’s ShelterCARD, or to Royal Oak Civic Foundation when a card has none.",
    );
  });

  it("previews the 5A disclosure with the pledged status and no given amounts", () => {
    const html = render([rocf], {
      ...on,
      typicalSale: "60",
      recipientId: "rocf",
      cap: "60",
      endsOn: "2026-12-31",
    });
    expect(html).toContain(
      "<strong>Main Street Pet Supply gives $3 for each ShelterCARD reward used, up to $60 a month, from Dec 1 to Dec 31, 2026.</strong>",
    );
    expect(html).toContain(
      "Pledged. Collection starts when the rescue confirms.",
    );
    expect(html).toContain(
      "Saved as $3.00 for each reward used, from 5% of a $60 sale.",
    );
    expect(html).not.toMatch(/donated|tax[- ]deductible/i);
  });

  it("explains a problem instead of previewing", () => {
    const html = render([rocf], {
      ...on,
      typicalSale: "60",
      recipientId: "rocf",
      cap: "2",
      capTouched: true,
    });
    expect(html).toContain(
      "Enter a monthly cap at least the amount per reward",
    );
    expect(html).not.toContain("What Guardians will read");
  });
});

describe("the suggested cap", () => {
  it("follows the tile and the estimate until the business types a cap", () => {
    let state = withCap(on, { typicalSale: "60" });
    expect(state.cap).toBe("60");
    state = withCap(state, { choice: "1000" });
    expect(state.cap).toBe("120");
    state = withCap(state, { estimate: "5" });
    expect(state.cap).toBe("30");
    state = withCap(state, { cap: "45" });
    state = withCap(state, { choice: "200" });
    expect(state.cap).toBe("45");
  });

  it("stays within the database limits", () => {
    expect(suggestedCapMinor(300, 20)).toBe(6000);
    expect(suggestedCapMinor(100_000, 10_000)).toBe(1_000_000);
  });
});

describe("the default shelter (GB-3, issue 695)", () => {
  const fallback = { ...rocf, listing_id: "listing-1" };
  const other = {
    id: "aar",
    public_name: "Another Animal Rescue",
    designation: null,
  };
  const choice = (state: ShelterDonationState) =>
    renderToStaticMarkup(
      <RecipientChoice
        defaultRecipient={fallback}
        recipients={[rocf, other]}
        state={state}
        onChange={() => {}}
      />,
    );

  it("asks the business to confirm its default for this reward", () => {
    const html = choice({
      ...on,
      recipientId: "rocf",
      recipientMode: "default",
    });
    expect(html).toContain("Backup shelter for a pet whose card has none");
    expect(html).toContain(
      "Your default: Royal Oak Civic Foundation for the Royal Oak Animal Shelter",
    );
    expect(html).toContain('type="hidden" name="giveRecipient" value="rocf"');
    expect(html).not.toContain("<select");
  });

  it("lets the business choose a different shelter and save it as the default", () => {
    const html = choice({ ...on, recipientId: "aar", recipientMode: "other" });
    expect(html).toContain("A different shelter or rescue");
    expect(html).toContain('name="giveRecipient"');
    expect(html).toContain("<select");
    expect(html).toContain("Make this my default shelter for future rewards");
  });

  it("offers to save the first choice as the default when none is set", () => {
    const html = renderToStaticMarkup(
      <RecipientChoice
        defaultRecipient={null}
        recipients={[rocf]}
        state={{ ...on, recipientId: "rocf" }}
        onChange={() => {}}
      />,
    );
    expect(html).not.toContain("Your default");
    expect(html).toContain(
      "Save this as my default shelter for future rewards",
    );
  });
});
