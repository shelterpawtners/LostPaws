import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

export type TabItem = {
  id: string;
  label: ReactNode;
  /** Panel content, rendered only while selected. Omit for a segmented
   * control that just drives outside state. */
  panel?: ReactNode;
  disabled?: boolean;
};

/** Index to move to for an arrow/Home/End key, skipping disabled tabs and
 * wrapping. Returns null for keys that do not navigate. Pure for testing. */
export function nextTabIndex(
  key: string,
  current: number,
  disabled: boolean[],
  orientation: "horizontal" | "vertical" = "horizontal",
): number | null {
  const n = disabled.length;
  const prev = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
  const next = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
  let step = 0;
  let start = current;
  if (key === next) step = 1;
  else if (key === prev) step = -1;
  else if (key === "Home") {
    start = -1;
    step = 1;
  } else if (key === "End") {
    start = n;
    step = -1;
  } else return null;
  for (let i = 1; i <= n; i++) {
    const idx = (((start + step * i) % n) + n) % n;
    if (!disabled[idx]) return idx;
  }
  return null;
}

/** ARIA tabs (automatic activation, roving tabindex). `variant="segmented"`
 * restyles the same markup as a pill switch. Controlled: pass value+onChange. */
export function Tabs({
  items,
  value,
  onChange,
  label,
  variant = "tabs",
  orientation = "horizontal",
  className,
}: {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  /** Accessible name for the tablist. */
  label: string;
  variant?: "tabs" | "segmented";
  orientation?: "horizontal" | "vertical";
  className?: string;
}) {
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = items.findIndex((t) => t.id === value && !t.disabled);
  const tabbable =
    selected >= 0 ? selected : items.findIndex((t) => !t.disabled);
  const tabId = (id: string) => `${base}-tab-${id}`;
  const panelId = (id: string) => `${base}-panel-${id}`;

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const from = refs.current.findIndex((el) => el === document.activeElement);
    if (from < 0) return;
    const to = nextTabIndex(
      e.key,
      from,
      items.map((t) => !!t.disabled),
      orientation,
    );
    if (to === null) return;
    e.preventDefault();
    refs.current[to]?.focus();
    onChange(items[to].id);
  }

  const active = selected >= 0 ? items[selected] : undefined;
  const cls = ["sp-tabs", `sp-tabs--${variant}`, className]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cls} data-orientation={orientation}>
      <div
        role="tablist"
        aria-label={label}
        aria-orientation={orientation}
        className="sp-tabs__list"
        onKeyDown={onKeyDown}
      >
        {items.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={tabId(t.id)}
            aria-selected={i === selected}
            aria-controls={t.panel !== undefined ? panelId(t.id) : undefined}
            tabIndex={i === tabbable ? 0 : -1}
            disabled={t.disabled}
            className="sp-tabs__tab"
            onClick={() => onChange(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {active?.panel !== undefined && (
        <div
          role="tabpanel"
          id={panelId(active.id)}
          aria-labelledby={tabId(active.id)}
          tabIndex={0}
          className="sp-tabs__panel"
        >
          {active.panel}
        </div>
      )}
    </div>
  );
}
