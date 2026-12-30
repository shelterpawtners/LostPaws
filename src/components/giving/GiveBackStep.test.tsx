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
const on: ShelterDonationState = { ...off, on: "on" };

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
  it("says donations are coming soon when no recipient has agreed", () => {
    const html = render([]);
    expect(html).toContain("Shelter donation");
    expect(html).toContain("Donations coming soon");
    expect(html).not.toContain("<select");
  });

  it("offers a safe way on when recipients cannot load", () => {
    expect(render(null)).toContain("add a shelter donation later");
  });

  it("is optional: off by default, with no fields until turned on", () => {
    const html = render([rocf]);
    expect(html).toContain("Pledge a shelter donation with this reward");
    expect(html).not.toContain('name="giveTypical"');
    expect(html).toContain("Skipping this step doesn’t change your reward.");
  });

  it("uses the owner's paired invitation, both sentences together", () => {
    const html = render([rocf]);
    expect(html).toContain(
      "We value donations to local shelters, and we invite every Pawtner to add one to each offer they create. Offers marked Gives back pledge a gift to a local rescue.",
    );
    expect(html).not.toMatch(
      /every (offer|Pawtner offer) includes a gift|every purchase supports a shelter/i,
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
      '<option value="" selected="">Choose a shelter or rescue</option>',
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
    expect(html).toContain("Saved as $3.00 for each reward used (5% of $60).");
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
