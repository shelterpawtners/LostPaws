import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Tabs, nextTabIndex } from "./Tabs";

const items = [
  { id: "a", label: "A", panel: <p>Panel A</p> },
  { id: "b", label: "B", panel: <p>Panel B</p>, disabled: true },
  { id: "c", label: "C", panel: <p>Panel C</p> },
];

describe("Tabs markup", () => {
  const m = renderToStaticMarkup(
    <Tabs items={items} value="c" onChange={() => {}} label="Sections" />,
  );
  it("has tablist, tabs, and one labelled panel", () => {
    expect(m).toContain('role="tablist"');
    expect(m).toContain('aria-label="Sections"');
    expect(m.match(/role="tab"/g)).toHaveLength(3);
    expect(m.match(/role="tabpanel"/g)).toHaveLength(1);
    expect(m).toContain("Panel C");
    expect(m).not.toContain("Panel A");
    expect(m).toMatch(/aria-labelledby="[^"]*-tab-c"/);
  });
  it("uses roving tabindex and aria-selected", () => {
    expect(m.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(m.match(/tabindex="0"/g)!.length).toBe(2); // selected tab + panel
    expect(m.match(/tabindex="-1"/g)).toHaveLength(2);
  });
  it("marks disabled tabs", () => {
    expect(m).toMatch(/<button[^>]*disabled=""[^>]*>B/);
  });
  it("segmented variant and no-panel mode", () => {
    const s = renderToStaticMarkup(
      <Tabs
        variant="segmented"
        items={[{ id: "x", label: "X" }]}
        value="x"
        onChange={() => {}}
        label="Mode"
      />,
    );
    expect(s).toContain("sp-tabs--segmented");
    expect(s).not.toContain("tabpanel");
    expect(s).not.toContain("aria-controls");
  });
  it("falls back to first enabled tab when value is unknown", () => {
    const f = renderToStaticMarkup(
      <Tabs items={items} value="zzz" onChange={() => {}} label="L" />,
    );
    expect(f).not.toContain('aria-selected="true"');
    expect(f.match(/tabindex="0"/g)).toHaveLength(1);
  });
});

describe("nextTabIndex", () => {
  const dis = [false, true, false, false];
  it("moves with arrows, skips disabled, wraps", () => {
    expect(nextTabIndex("ArrowRight", 0, dis)).toBe(2);
    expect(nextTabIndex("ArrowRight", 3, dis)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, dis)).toBe(3);
    expect(nextTabIndex("ArrowLeft", 2, dis)).toBe(0);
  });
  it("Home and End jump to first and last enabled", () => {
    expect(nextTabIndex("Home", 2, dis)).toBe(0);
    expect(nextTabIndex("End", 0, dis)).toBe(3);
    expect(nextTabIndex("Home", 2, [true, false, false])).toBe(1);
  });
  it("vertical uses up/down and ignores left/right", () => {
    expect(nextTabIndex("ArrowDown", 0, dis, "vertical")).toBe(2);
    expect(nextTabIndex("ArrowRight", 0, dis, "vertical")).toBeNull();
  });
  it("ignores other keys and all-disabled lists", () => {
    expect(nextTabIndex("a", 0, dis)).toBeNull();
    expect(nextTabIndex("ArrowRight", 0, [true, true])).toBeNull();
  });
});
