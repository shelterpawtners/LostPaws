import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { EventMetadata } from "./EventMetadata";

const memberEvent = {
  details: "Family-friendly community event",
  service_area: "Detroit, MI",
  is_online: false,
  starts_at: "2027-05-08T16:00:00Z",
  ends_at: null,
  source_kind: "member",
  source_url: null,
  source_observed_at: null,
};

const publicEvent = {
  ...memberEvent,
  details: "Riverfront Community Center",
  source_kind: "public_source",
  source_url: "https://example.org/adoption-day",
  source_observed_at: "2026-12-10T00:00:00Z",
};

const organizer = { listing_id: "test-listing", display_name: "River Rescue" };

function renderMetadata(
  event: Parameters<typeof EventMetadata>[0]["event"],
  listing = organizer,
) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <EventMetadata event={event} organizer={listing} />
    </MemoryRouter>,
  );
}

describe("EventMetadata", () => {
  it("shows the organizer, publication source, date, venue and city", () => {
    const html = renderMetadata(publicEvent);
    expect(html).toContain("Listed from public sources");
    expect(html).toMatch(
      /href="[^"]*listing=test-listing"[^>]*>River Rescue<\/a>/,
    );
    expect(html).toContain('href="https://example.org/adoption-day"');
    expect(html).toContain("See the organizer&#x27;s event page");
    expect(html).toContain("Riverfront Community Center");
    expect(html).toContain("Detroit, MI");
    expect(html).toContain("2027");
    expect(html).toContain('dateTime="2026-12-10"');
  });

  it("keeps member event metadata free of public-source attribution", () => {
    const html = renderMetadata(memberEvent);
    expect(html).toContain("Detroit, MI");
    expect(html).not.toContain("Family-friendly community event");
    expect(html).not.toContain("Listed from public sources");
    expect(html).not.toContain("River Rescue");
  });

  it("never claims the organizer joined ShelterPawtners", () => {
    const html = renderMetadata(publicEvent);
    expect(html).not.toMatch(/partner|verified|member|participating/i);
  });

  it("omits the organizer link when no listing is available", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EventMetadata event={publicEvent} />
      </MemoryRouter>,
    );
    expect(html).toContain("Listed from public sources");
    expect(html).not.toContain("Organized by");
  });
});
