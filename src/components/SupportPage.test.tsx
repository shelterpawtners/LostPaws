import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { typeText } from "./admin-crm/support/cases";
import { SupportPage } from "./SupportPage";

vi.mock("../lib/supabase", () => ({ supabase: null }));

const session = { user: { id: "test-user" } } as Session;
const accepted = Object.keys(typeText).sort();

function render(topic = "") {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/support?topic=${topic}`]}>
      <SupportPage session={session} />
    </MemoryRouter>,
  );
}

describe("support categories", () => {
  it("offers every case type administrators work with, and no other", () => {
    const values = Array.from(
      render().matchAll(/<option value="([^"]+)"/g),
      (match) => match[1],
    );
    expect(values.sort()).toEqual(accepted);
  });

  it.each(["care", "sponsor", "integration", "network"])(
    "uses suggestion for %s",
    (topic) => {
      expect(render(topic)).toContain(
        '<option value="suggestion" selected="">',
      );
    },
  );
});

describe("with the help desk on", () => {
  const withDesk = (signedIn: Session | null) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <SupportPage session={signedIn} desk={<p>desk here</p>} />
      </MemoryRouter>,
    );

  it("puts the desk where the form was for a signed-in member", () => {
    expect(withDesk(session)).toContain("desk here");
    expect(withDesk(session)).not.toContain("Send us a request");
  });

  it("leaves the signed-out page as it was", () => {
    expect(withDesk(null)).not.toContain("desk here");
    expect(withDesk(null)).toContain("Send us a request");
  });
});
