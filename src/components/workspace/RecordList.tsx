import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ArrowDown, ArrowUp, PanelRight } from "lucide-react";
import { Button, Field } from "../../design/ui";
import { downloadCsv } from "../../lib/csv";
import {
  filterChoices,
  gridCsv,
  matchRows,
  sortRows,
  type Column,
  type SavedView,
  type Sort,
} from "./grid";

export type RecordListProps<T> = {
  /** Names the grid, for example "Partners". */
  label: string;
  /** Every loaded row; views, search and filters narrow it here. */
  rows: T[];
  rowId: (row: T) => string;
  /** The first column is the record's name; it opens the record. */
  columns: Column<T>[];
  /** The first view is the one shown on arrival. */
  views: SavedView<T>[];
  initialSort?: Sort;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Opens the record's own page. Without it a row only opens the panel. */
  onOpen?: (id: string) => void;
  /** What a row is called where the first column alone would repeat. */
  rowName?: (row: T) => string;
  /** False where the rows should not leave the screen as a file. */
  exportable?: boolean;
  /** The side panel's body for the selected row. */
  panel: (row: T) => ReactNode;
  /** A confirmation to show in the panel. */
  panelStatus?: string;
  /** Downloaded file name, without ".csv". */
  csvName: string;
  emptyText: string;
};

/** Saved views, search, filters, column choice, the grid and its side panel. */
export function RecordList<T>({
  label,
  rows,
  rowId,
  columns,
  views,
  initialSort,
  selectedId,
  onSelect,
  onOpen,
  rowName,
  exportable = true,
  panel,
  panelStatus,
  csvName,
  emptyText,
}: RecordListProps<T>) {
  const [viewId, setViewId] = useState(views[0]?.id);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState(initialSort);
  const [picked, setPicked] = useState(() =>
    columns.filter((c) => !c.optional).map((c) => c.id),
  );
  const [phone] = useState(
    () => window.matchMedia?.("(max-width: 767px)").matches === true,
  );
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const view = views.find((v) => v.id === viewId) ?? views[0];
  const nameColumn = columns[0];
  const shown = columns.filter((c, i) => i === 0 || picked.includes(c.id));
  const inView = view ? rows.filter(view.match) : rows;
  const list = sortRows(
    matchRows(inView, columns, query, filters),
    columns,
    sort,
  );
  const selected = rows.find((row) => rowId(row) === selectedId);
  const openId = selected ? rowId(selected) : null;

  // A newly picked row takes focus to its panel.
  useEffect(() => {
    if (openId) heading.current?.focus({ preventScroll: false });
  }, [openId]);

  function close() {
    const id = openId;
    onSelect(null);
    // The grid may have been hidden behind the panel; focus after it returns.
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>(`[data-preview="${CSS.escape(id ?? "")}"]`)
        ?.focus(),
    );
  }
  function onPanelKey(event: KeyboardEvent) {
    // Escape inside a form leaves the typed text alone.
    if (event.key !== "Escape" || (event.target as Element).closest("form"))
      return;
    close();
  }
  // The record takes the panel's place, so Back returns to the row.
  function open(id: string) {
    if (!onOpen) return onSelect(id);
    onSelect(null);
    onOpen(id);
  }
  const toggleSort = (column: string) =>
    setSort((s) => ({
      column,
      direction:
        s?.column === column && s.direction === "ascending"
          ? "descending"
          : "ascending",
    }));

  const active = Object.values(filters).filter(Boolean).length;
  // Phones fold these away so the first record is on the first screen.
  const narrowing = (
    <>
      {columns
        .filter((c) => c.filter)
        .map((c) => (
          <Field key={c.id} label={c.label}>
            <select
              value={filters[c.id] ?? ""}
              onChange={(e) =>
                setFilters((f) => ({ ...f, [c.id]: e.target.value }))
              }
            >
              <option value="">All</option>
              {filterChoices(rows, c).map((choice) => (
                <option key={choice}>{choice}</option>
              ))}
            </select>
          </Field>
        ))}
      {/* The column headings are hidden on phones, so sorting moves here. */}
      <Field label="Sort by" className="gridTools__sort">
        <select
          value={sort ? `${sort.column}:${sort.direction}` : ""}
          onChange={(e) => {
            const [column, direction] = e.target.value.split(":");
            setSort(
              column
                ? { column, direction: direction as Sort["direction"] }
                : undefined,
            );
          }}
        >
          <option value="">As listed</option>
          {shown.flatMap((c) =>
            (["ascending", "descending"] as const).map((direction) => (
              <option
                key={`${c.id}:${direction}`}
                value={`${c.id}:${direction}`}
              >
                {c.label}, {direction}
              </option>
            )),
          )}
        </select>
      </Field>
    </>
  );

  // Phones reach the records sooner with these below the list.
  const tools = (
    <>
      <details className="gridColumns">
        <summary>Columns</summary>
        <fieldset>
          <legend>Columns shown</legend>
          {columns.slice(1).map((c) => (
            <label key={c.id}>
              <input
                type="checkbox"
                checked={picked.includes(c.id)}
                onChange={(e) =>
                  setPicked((ids) =>
                    e.target.checked
                      ? [...ids, c.id]
                      : ids.filter((id) => id !== c.id),
                  )
                }
              />
              {c.label}
            </label>
          ))}
        </fieldset>
      </details>
      {exportable && (
        <Button
          variant="secondary"
          size="sm"
          disabled={list.length === 0}
          onClick={() => downloadCsv(`${csvName}.csv`, gridCsv(list, shown))}
        >
          Download CSV
        </Button>
      )}
    </>
  );

  return (
    <div className="recordList" ref={root} data-open={openId ? "" : undefined}>
      <div className="recordList__main">
        <div
          className="savedViews"
          role="group"
          aria-label={`Saved views of ${label}`}
        >
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={v.id === view?.id}
              onClick={() => {
                setViewId(v.id);
                onSelect(null);
              }}
            >
              {v.label} <span>{rows.filter(v.match).length}</span>
            </button>
          ))}
        </div>

        <div className="gridTools">
          <Field label="Search" className="gridTools__search">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          {phone ? (
            <details className="gridFilters">
              <summary>
                Filter and sort{active > 0 && ` (${active} on)`}
              </summary>
              <div>{narrowing}</div>
            </details>
          ) : (
            narrowing
          )}
          {!phone && tools}
        </div>

        <p className="gridCount" role="status">
          {list.length} of {rows.length}
        </p>
        {list.length === 0 ? (
          <p className="gridEmpty">
            {rows.length === 0
              ? emptyText
              : query || active > 0
                ? "No records match."
                : "Nothing in this view."}
          </p>
        ) : (
          // Explicit roles keep table meaning when phones stack the cells.
          <table className="recordGrid" role="table" aria-label={label}>
            <thead role="rowgroup">
              <tr role="row">
                {shown.map((c) => {
                  const direction =
                    sort?.column === c.id ? sort.direction : undefined;
                  return (
                    <th
                      key={c.id}
                      role="columnheader"
                      scope="col"
                      aria-sort={direction ?? "none"}
                    >
                      <button type="button" onClick={() => toggleSort(c.id)}>
                        {c.label}
                        {direction === "ascending" && (
                          <ArrowUp aria-hidden="true" />
                        )}
                        {direction === "descending" && (
                          <ArrowDown aria-hidden="true" />
                        )}
                      </button>
                    </th>
                  );
                })}
                <th role="columnheader" scope="col">
                  <span className="workspaceHidden">Preview</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {list.map((row) => {
                const id = rowId(row);
                const name = String(nameColumn.value(row));
                return (
                  <tr
                    key={id}
                    role="row"
                    data-row={id}
                    className={
                      id === openId ? "recordGrid__selected" : undefined
                    }
                    onClick={(event) => {
                      // Controls inside the row act on their own.
                      if (!(event.target as Element).closest("button, a"))
                        onSelect(id);
                    }}
                  >
                    {shown.map((c, i) => (
                      <td key={c.id} role="cell" data-label={c.label}>
                        {i === 0 ? (
                          <button
                            type="button"
                            className="recordGrid__name"
                            onClick={() => open(id)}
                          >
                            {name}
                          </button>
                        ) : (
                          (c.render?.(row) ?? c.value(row))
                        )}
                      </td>
                    ))}
                    <td role="cell" className="recordGrid__preview">
                      <button
                        type="button"
                        data-preview={id}
                        aria-label={`Preview ${rowName?.(row) ?? name}`}
                        aria-expanded={id === openId}
                        onClick={() => onSelect(id)}
                      >
                        <PanelRight aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {phone && <div className="gridTools">{tools}</div>}
      </div>

      {selected && (
        <section
          className="sidePanel"
          aria-labelledby={`${csvName}-panel-title`}
          onKeyDown={onPanelKey}
        >
          <div className="sidePanel__top">
            <Button variant="ghost" size="sm" onClick={close}>
              Close panel
            </Button>
            {onOpen && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => open(rowId(selected))}
              >
                View record
              </Button>
            )}
          </div>
          <h2 id={`${csvName}-panel-title`} ref={heading} tabIndex={-1}>
            {String(nameColumn.value(selected))}
          </h2>
          <p role="status" aria-live="polite" className="workspaceStatus">
            {panelStatus}
          </p>
          <div key={rowId(selected)} className="sidePanel__body">
            {panel(selected)}
          </div>
        </section>
      )}
    </div>
  );
}
