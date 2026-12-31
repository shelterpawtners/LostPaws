import { describe, expect, it } from "vitest";
import {
  filterChoices,
  gridCsv,
  matchRows,
  sortRows,
  type Column,
} from "./grid";

type Row = { name: string; type: string; offers: number; joined: string };
const columns: Column<Row>[] = [
  { id: "name", label: "Name", value: (r) => r.name },
  { id: "type", label: "Type", value: (r) => r.type, filter: true },
  { id: "offers", label: "Offers", value: (r) => r.offers },
  { id: "joined", label: "Joined", value: (r) => r.joined },
];
const rows: Row[] = [
  { name: "Beta", type: "Shelter", offers: 2, joined: "" },
  { name: "alpha", type: "Pet business", offers: 10, joined: "2026-12-01" },
  { name: "=Gamma", type: "Shelter", offers: 0, joined: "2026-11-01" },
];
const names = (list: Row[]) => list.map((r) => r.name);

describe("grid", () => {
  it("sorts numbers as numbers and keeps empty values last", () => {
    expect(
      names(
        sortRows(rows, columns, { column: "offers", direction: "ascending" }),
      ),
    ).toEqual(["=Gamma", "Beta", "alpha"]);
    for (const direction of ["ascending", "descending"] as const)
      expect(
        names(sortRows(rows, columns, { column: "joined", direction })).at(-1),
      ).toBe("Beta");
    expect(sortRows(rows, columns)).toBe(rows);
  });

  it("searches every column and applies filters together", () => {
    expect(names(matchRows(rows, columns, "shelter", {}))).toEqual([
      "Beta",
      "=Gamma",
    ]);
    expect(names(matchRows(rows, columns, "gam", { type: "Shelter" }))).toEqual(
      ["=Gamma"],
    );
    expect(filterChoices(rows, columns[1])).toEqual([
      "Pet business",
      "Shelter",
    ]);
  });

  it("finds a row under each of a column's several values", () => {
    const joint: Column<Row>[] = [
      { ...columns[1], filterValues: (r) => r.type.split(" ") },
    ];
    expect(names(matchRows(rows, joint, "", { type: "Pet" }))).toEqual([
      "alpha",
    ]);
    expect(filterChoices(rows, joint[0])).toEqual([
      "business",
      "Pet",
      "Shelter",
    ]);
  });

  it("exports the given columns and neutralises formulas", () => {
    expect(gridCsv(rows.slice(2), columns.slice(0, 3))).toBe(
      '"Name","Type","Offers"\r\n"\'=Gamma","Shelter","0"\r\n',
    );
  });
});
