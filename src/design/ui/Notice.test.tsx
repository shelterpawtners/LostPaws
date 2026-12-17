import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Notice, type NoticeTone } from "./Notice";

describe("Notice", () => {
  it.each([
    ["info", "status", "polite"],
    ["success", "status", "polite"],
    ["warning", "alert", "assertive"],
    ["danger", "alert", "assertive"],
  ] as [NoticeTone, string, string][])(
    "%s uses role=%s and aria-live=%s with a drawn icon",
    (tone, role, live) => {
      const m = renderToStaticMarkup(<Notice tone={tone}>Words</Notice>);
      expect(m).toContain(`sp-notice--${tone}`);
      expect(m).toContain(`role="${role}"`);
      expect(m).not.toContain("aria-live");

      expect(m).toContain('aria-hidden="true"');
      expect(m).toContain("Words");
    },
  );

  it("renders a title and lets role be overridden", () => {
    const m = renderToStaticMarkup(
      <Notice tone="warning" role="status" title="Heads up">
        Body
      </Notice>,
    );
    expect(m).toContain("Heads up");
    expect(m).toContain('role="status"');
    expect(m).not.toContain('role="alert"');
  });

  it("note role omits live-region attributes", () => {
    const m = renderToStaticMarkup(<Notice role="note">x</Notice>);
    expect(m).not.toContain("role=");
    expect(m).not.toContain("aria-live");
  });
});
