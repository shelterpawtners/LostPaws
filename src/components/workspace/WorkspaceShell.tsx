import { useEffect, useRef, type ReactNode } from "react";
import "./workspace.css";

export type WorkspaceItem = { id: string; label: string; count?: number };

/**
 * The left menu (a wrapping row on small screens) and the page beside it.
 * With `menu={false}` only the page shows, in the same tree position.
 */
export function WorkspaceShell({
  label,
  items,
  current,
  onSelect,
  menu = true,
  children,
}: {
  label: string;
  items: WorkspaceItem[];
  current: string;
  onSelect: (id: string) => void;
  menu?: boolean;
  children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  // On phones the menu is one scrolling row: keep the current page in view.
  useEffect(() => {
    const row = bar.current;
    const active = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && active) row.scrollLeft = active.offsetLeft - row.offsetLeft - 16;
  }, [current, menu]);
  return (
    <div className={menu ? "workspace" : "workspace workspace--bare"}>
      {menu && (
        // Not a <nav>: the site styles that element as the header menu.
        <div
          ref={bar}
          className="workspaceMenu"
          role="navigation"
          aria-label={label}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={item.id === current ? "page" : undefined}
              onClick={() => onSelect(item.id)}
            >
              <span>{item.label}</span>
              {!!item.count && <span>{item.count}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="workspaceMain">{children}</div>
    </div>
  );
}
