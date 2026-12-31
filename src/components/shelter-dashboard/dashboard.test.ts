import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../../lib/supabase", () => ({ supabase: { rpc } }));

import {
  csvCell,
  loadCounts,
  loadReportRows,
  petHref,
  reportCsv,
  stageBuckets,
  todoBuckets,
  type ReportRow,
} from "./dashboard";

const row: ReportRow = {
  metric: "adoption",
  shelter_pet_id: "p1",
  pet_name: "Juno",
  species: "dog",
  source_animal_id: "A-1",
  occurred_at: "2026-04-01T03:30:00Z",
  days_to_adoption: 20,
  offer_title: null,
  total_count: 1,
};

beforeEach(() => rpc.mockReset());

describe("CSV download", () => {
  it.each(["=1+1", "+1", "-1", "@SUM(A1)"])(
    "never lets %s start a cell",
    (value) => expect(csvCell(value)).toBe(`'${value}`),
  );

  it("escapes before it quotes", () => {
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`);
    expect(csvCell("a,b\nc")).toBe('"a,b\nc"');
    expect(csvCell(null)).toBe("");
  });

  it("escapes every text column a shelter can type into", () => {
    const line = reportCsv([
      {
        ...row,
        pet_name: "=name",
        species: "+species",
        source_animal_id: "-id",
        offer_title: "@offer",
      },
    ]).split("\r\n")[1];
    expect(line).toBe(
      "Adoption completed,'=name,'+species,'-id,2026-03-31,20,'@offer",
    );
  });

  it("holds no adopter contact details, even if a row carried them", () => {
    const csv = reportCsv([
      {
        ...row,
        adopter_name: "Pat",
        adopter_email: "pat@example.invalid",
      } as ReportRow,
    ]);
    expect(csv).not.toMatch(/adopter|email|phone|Pat|@/i);
  });
});

describe("loading", () => {
  it("downloads every page of the report", async () => {
    rpc.mockResolvedValueOnce({
      data: [{ ...row, total_count: 2 }],
      error: null,
    });
    rpc.mockResolvedValueOnce({
      data: [{ ...row, total_count: 2 }],
      error: null,
    });
    await expect(
      loadReportRows("org", "2026-03-01", "2026-03-31"),
    ).resolves.toHaveLength(2);
    expect(rpc.mock.calls.map(([, args]) => args.p_offset)).toEqual([0, 1]);
  });

  it("asks for the shelter it was given and keeps counts as numbers", async () => {
    rpc.mockResolvedValue({
      data: [{ bucket: "in_care", item_count: "3" }],
      error: null,
    });
    await expect(loadCounts("org-1")).resolves.toEqual({ in_care: 3 });
    expect(rpc).toHaveBeenCalledWith("shelter_dashboard_counts", {
      p_shelter_organization_id: "org-1",
    });
  });

  it("passes a refusal on", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    await expect(loadCounts("other")).rejects.toEqual({ code: "42501" });
  });
});

describe("the dashboard's rows", () => {
  it("has the five to-do rows and five stages of the plan", () => {
    expect(todoBuckets).toHaveLength(5);
    expect(stageBuckets).toHaveLength(5);
  });

  it("links to the existing pet screen", () => {
    expect(petHref("abc", "org")).toBe(
      "/shelter/adoptions?shelter=org&record=abc",
    );
  });
});
