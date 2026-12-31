import type { ReactNode } from "react";
import { toCsv } from "../../lib/csv";

export type Column<T> = {
  id: string;
  label: string;
  /** The plain value: what is searched, sorted, filtered and exported. */
  value: (row: T) => string | number;
  /** How the cell reads on screen, when that differs from the value. */
  render?: (row: T) => ReactNode;
  /** Offers a select of this column's values above the grid. */
  filter?: boolean;
  /** The choices a row answers to, when it can have several. */
  filterValues?: (row: T) => string[];
  /** Left out until picked under Columns. The first column is always shown. */
  optional?: boolean;
};

export type SavedView<T> = {
  id: string;
  label: string;
  match: (row: T) => boolean;
};

export type Sort = { column: string; direction: "ascending" | "descending" };

/** Empty values go last in both directions. */
export function sortRows<T>(rows: T[], columns: Column<T>[], sort?: Sort) {
  const column = columns.find((c) => c.id === sort?.column);
  if (!column) return rows;
  const sign = sort!.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = column.value(a);
    const y = column.value(b);
    if (x === y) return 0;
    if (x === "") return 1;
    if (y === "") return -1;
    return typeof x === "number" && typeof y === "number"
      ? (x - y) * sign
      : String(x).localeCompare(String(y), "en-US") * sign;
  });
}

/** Search covers every column, shown or not. */
export function matchRows<T>(
  rows: T[],
  columns: Column<T>[],
  query: string,
  filters: Record<string, string>,
) {
  const needle = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      columns.every(
        (c) => !filters[c.id] || filterValues(c, row).includes(filters[c.id]),
      ) &&
      (!needle ||
        columns.some((c) =>
          String(c.value(row)).toLowerCase().includes(needle),
        )),
  );
}

const filterValues = <T>(column: Column<T>, row: T) =>
  column.filterValues?.(row) ?? [String(column.value(row))];

export function filterChoices<T>(rows: T[], column: Column<T>) {
  return [...new Set(rows.flatMap((row) => filterValues(column, row)))]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "en-US"));
}

export function gridCsv<T>(rows: T[], columns: Column<T>[]) {
  return toCsv([
    columns.map((c) => c.label),
    ...rows.map((row) => columns.map((c) => c.value(row))),
  ]);
}
