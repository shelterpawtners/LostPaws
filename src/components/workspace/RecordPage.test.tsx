import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecordPage } from "./RecordPage";

const page = (editor?: () => ReactNode) =>
  renderToStaticMarkup(
    <RecordPage
      title="Pepper"
      backLabel="Back to adoptions"
      onBack={() => {}}
      details={<p>Read only</p>}
      editor={editor}
      tabs={[{ id: "card", label: "Report card", panel: <p>Card</p> }]}
    />,
  );

describe("RecordPage", () => {
  it("opens read-only, offering Edit only when there is an editor", () => {
    const readOnly = page();
    expect(readOnly).toContain("Read only");
    expect(readOnly).not.toContain("Edit");
    const editable = page(() => <form />);
    expect(editable).toContain("Edit");
    expect(editable).not.toContain("<form");
  });

  it("puts the tabs before the details and makes the heading focusable", () => {
    const m = page();
    expect(m.indexOf('role="tablist"')).toBeLessThan(m.indexOf("Read only"));
    expect(m).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Pepper<\/h1>/);
  });
});
