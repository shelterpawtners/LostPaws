import type { ReactNode } from "react";
import { usePhone } from "../../lib/use-phone";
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
  // A long menu folds away on phones so the page starts on the first screen.
  const folded = usePhone() && items.length > 6;
  const buttons = items.map((item) => (
    <button
      key={item.id}
      type="button"
      aria-current={item.id === current ? "page" : undefined}
      onClick={(event) => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        onSelect(item.id);
      }}
    >
      <span>{item.label}</span>
      {!!item.count && <span>{item.count}</span>}
    </button>
  ));
  return (
    <div className={menu ? "workspace" : "workspace workspace--bare"}>
      {menu && (
        // Not a <nav>: the site styles that element as the header menu.
        <div className="workspaceMenu" role="navigation" aria-label={label}>
          {folded ? (
            <details className="workspaceMenuFold">
              <summary>
                Menu: {items.find((item) => item.id === current)?.label}
              </summary>
              <div>{buttons}</div>
            </details>
          ) : (
            buttons
          )}
        </div>
      )}
      <div className="workspaceMain">{children}</div>
    </div>
  );
}
