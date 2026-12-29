import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupportPage } from "./SupportPage";

vi.mock("../lib/supabase", () => ({ supabase: null }));

const session = { user: { id: "test-user" } } as Session;
const accepted = [
  "bug",
  "account_auth",
  "marketplace_offer",
  "privacy_safety",
  "suggestion",
  "other",
];

function render(topic = "") {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/support?topic=${topic}`]}>
      <SupportPage session={session} />
    </MemoryRouter>,
  );
}

describe("support categories", () => {
  it("offers only categories accepted by support_tickets", () => {
    const values = Array.from(
      render().matchAll(/<option value="([^"]+)"/g),
      (match) => match[1],
    );
    expect(values).toEqual(accepted);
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
