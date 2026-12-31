import { describe, expect, it } from "vitest";
import {
  formFor,
  formProblems,
  missingFacts,
  recipientTerms,
  saveProblem,
  type Recipient,
} from "./recipients";

const today = "2027-01-05";
const row: Recipient = {
  id: "r1",
  organization_id: "o1",
  public_name: "Synthetic Civic Foundation",
  designation: "for the synthetic shelter",
  ein: "00-0000000",
  provider_recipient_id: null,
  authorization_reference: "Signed letter, private folder",
  // 11 PM on January 1 in Detroit.
  authorized_at: "2027-01-02T04:00:00Z",
  ag_registration_checked_on: "2027-01-03",
  ag_registration_reference: "Exempt",
  eligibility_status: "eligible",
  can_receive: true,
  name_shared: false,
  pledged_minor: 0,
};

describe("pledge recipients", () => {
  it("sends every saved field again, because a save replaces the record", () => {
    expect(recipientTerms(formFor(row))).toEqual({
      public_name: "Synthetic Civic Foundation",
      designation: "for the synthetic shelter",
      organization_id: "o1",
      ein: "00-0000000",
      provider_recipient_id: "",
      authorization_reference: "Signed letter, private folder",
      authorized_at: "2027-01-01T12:00:00Z",
      ag_registration_checked_on: "2027-01-03",
      ag_registration_reference: "Exempt",
      eligibility_status: "eligible",
    });
  });

  it("starts a new record as not ready, with nothing approved", () => {
    expect(formFor()).toMatchObject({ name: "", status: "pending" });
    expect(formProblems({ ...formFor(), name: "New" }, today)).toEqual({});
  });

  it.each([
    ["name", "public name"],
    ["ein", "EIN"],
    ["permission", "written permission and its date"],
    ["permissionOn", "written permission and its date"],
    ["registrationOn", "charity registration check"],
  ] as const)("refuses approval without %s", (field, words) => {
    const form = { ...formFor(row), [field]: "" };
    expect(missingFacts(form)).toEqual([words]);
    expect(formProblems(form, today).status).toContain(words);
    expect(
      formProblems({ ...form, status: "pending" }, today).status,
    ).toBeUndefined();
  });

  it("refuses a wrong EIN and future dates", () => {
    const problems = formProblems(
      {
        ...formFor(row),
        ein: "123456789",
        permissionOn: "2027-01-06",
        registrationOn: "2027-01-06",
      },
      today,
    );
    expect(Object.keys(problems).sort()).toEqual([
      "ein",
      "permissionOn",
      "registrationOn",
    ]);
  });

  it("explains a shelter that already has a record", () => {
    expect(saveProblem({ hint: "recipient_exists" })).toContain("already has");
    expect(saveProblem({})).toContain("could not be saved");
  });
});
