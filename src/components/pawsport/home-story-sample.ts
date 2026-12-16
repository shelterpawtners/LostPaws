import { toPetRecord } from "./pawsport-record";

/**
 * The example pet profile shown on the home page (issue 558, P5). Built through
 * the same mapper as a real record, so the banner book renders exactly like
 * the product. Every name, code and date is an example; offers carry no
 * invented amounts (OD-003).
 */
export const SAMPLE_PAWSPORT = toPetRecord("example", {
  edition: "certified",
  issued_on: "2026-11-08",
  pawsport_number: "SP0001847",
  identity: {
    name: "Biscuit",
    species: "dog",
    breed: "Mixed breed",
    sex: "female",
    altered_status: "spayed",
    birth_date: "2022-03-14",
    coat: "Tan, short",
    eye_colour: "Amber",
  },
  certification: {
    code: "SC-EXAMPLE-01",
    issued_at: "2026-11-08T15:00:00Z",
    shelter_name: "Example County Animal Shelter",
    status: "active",
  },
  location: { city: "Royal Oak", state_province: "MI" },
  care: {
    good_with_dogs: true,
    good_with_children: true,
    feeding: "2 cups twice a day",
    exercise: "Two long walks",
    house_trained: true,
  },
  guardian: {
    relationship: "primary",
    since: "2026-11-08T15:00:00Z",
    preferences: {
      contact_method: "platform_messages",
      sharing_preference: "ask_me_first",
      event_invites: "nearby",
    },
    emergency_contact_on_file: true,
  },
  visit_log: {
    visits: [
      { visit_on: "2026-11-20", practice_name: "Example Animal Hospital" },
    ],
  },
  journey: [
    {
      at: "2026-09-02T12:00:00Z",
      kind: "shelter",
      type: "stray_intake",
      source: "Example County Animal Shelter",
    },
    {
      at: "2026-11-08T15:00:00Z",
      kind: "verified",
      type: "adoption_verified",
      source: "Example County Animal Shelter",
    },
  ],
  offers: {
    claims: [
      {
        claim_code: "SPX-EXAMPLE",
        business_name: "Example Pet Supply",
        offer_title: "Adoption welcome offer",
        tier_applied: "certified",
        claimed_at: "2026-11-20T15:00:00Z",
        display_state: "claimed",
      },
    ],
  },
});

/**
 * A standard pet profile, for the home page comparison beside the
 * certified one (issue 558, R5.6). Any pet can have one; it carries no Stamp.
 */
export const SAMPLE_STANDARD = toPetRecord("example-standard", {
  edition: "standard",
  pawsport_number: "PP0002210",
  identity: {
    name: "Pepper",
    species: "cat",
    breed: "Domestic shorthair",
  },
  location: { city: "Ferndale", state_province: "MI" },
});
