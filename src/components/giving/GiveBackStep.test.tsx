import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GiveBackFields } from "./GiveBackStep";

const rocf = {
  id: "rocf",
  public_name: "Royal Oak Civic Foundation",
  designation: "for the Royal Oak Animal Shelter",
};
const empty = {
  amount: "",
  cap: "",
  recipientId: "",
  startsOn: "2026-12-01",
  endsOn: "",
};

function render(recipients: (typeof rocf)[] | null | undefined, input = empty) {
  return renderToStaticMarkup(
    <GiveBackFields
      businessName="Main Street Pet Supply"
      recipients={recipients}
      input={input}
      onChange={() => {}}
    />,
  );
}

describe("GiveBackFields", () => {
  it("says donations are coming soon when no recipient has agreed", () => {
    const html = render([]);
    expect(html).toContain("Donations coming soon");
    expect(html).not.toContain("<select");
  });

  it("offers a safe way on when recipients cannot load", () => {
    expect(render(null)).toContain("add a give-back later");
  });

  it("lists only the given recipients with no default and no preview yet", () => {
    const html = render([rocf]);
    expect(html).toContain(
      '<option value="" selected="">Choose a recipient</option>',
    );
    expect(html).toContain(
      "Royal Oak Civic Foundation for the Royal Oak Animal Shelter",
    );
    expect(html).not.toContain("What Guardians will read");
  });

  it("previews the exact 5A disclosure and the monthly worst case", () => {
    const html = render([rocf], {
      amount: "1",
      cap: "100",
      recipientId: "rocf",
      startsOn: "2026-12-01",
      endsOn: "2026-12-31",
    });
    expect(html).toContain(
      "<strong>Main Street Pet Supply gives $1 for each ShelterCARD reward used, up to $100 a month, from Dec 1 to Dec 31, 2026.</strong>",
    );
    expect(html).toContain(
      "recommended for the Royal Oak Civic Foundation for the Royal Oak Animal Shelter, which has agreed to take part.",
    );
    expect(html).toContain("At most $100 this month.");
  });

  it("explains a problem instead of previewing", () => {
    const html = render([rocf], {
      ...empty,
      amount: "5",
      cap: "4",
      recipientId: "rocf",
      endsOn: "2026-12-31",
    });
    expect(html).toContain(
      "Enter a monthly cap at least the amount per reward",
    );
    expect(html).not.toContain("What Guardians will read");
  });
});
