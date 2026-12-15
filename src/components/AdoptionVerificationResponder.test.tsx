import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import {
  AdoptionVerificationResponder,
  formatDateOnly,
} from "./AdoptionVerificationResponder";

vi.mock("../lib/supabase", () => ({ supabase: null }));

describe("formatDateOnly", () => {
  it("keeps a date-only value on the same calendar day in every time zone", () => {
    const expected = new Date(2026, 2, 1).toLocaleDateString(undefined, {
      dateStyle: "long",
    });
    expect(formatDateOnly("2026-03-01")).toBe(expected);
  });

  it("returns values that are not date-only unchanged", () => {
    expect(formatDateOnly("soon")).toBe("soon");
  });
});

describe("AdoptionVerificationResponder", () => {
  it("shows the secure loading state before the link is checked", () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/verify/adoption/fixture"]}>
        <Routes>
          <Route
            path="/verify/adoption/:token"
            element={<AdoptionVerificationResponder />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(markup).toContain("Checking secure verification link");
    expect(markup).not.toContain("<h1");
  });
});
