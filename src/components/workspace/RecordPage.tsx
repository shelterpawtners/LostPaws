import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { Button, Tabs, type TabItem } from "../../design/ui";

/**
 * The full record: heading, actions, tabs, and the read-only details beside
 * them (below them on phones). `editor` adds an Edit button that swaps the
 * details for its form.
 */
export function RecordPage({
  title,
  badge,
  backLabel,
  onBack,
  actions,
  status,
  tabs,
  details,
  editor,
}: {
  title: string;
  badge?: ReactNode;
  backLabel: string;
  onBack: () => void;
  actions?: ReactNode;
  status?: string;
  tabs: (TabItem & { panel: ReactNode })[];
  details: ReactNode;
  editor?: (done: () => void) => ReactNode;
}) {
  const [tab, setTab] = useState(tabs[0]?.id ?? "");
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div className="recordPage">
      <div className="recordPage__head">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
          {backLabel}
        </Button>
        <div className="recordPage__title">
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {badge}
        </div>
        <p role="status" aria-live="polite" className="workspaceStatus">
          {status}
        </p>
        {actions}
      </div>
      <div className="recordPage__body">
        <Tabs
          items={tabs}
          value={tab}
          onChange={setTab}
          label={`${title} sections`}
        />
        <section className="recordPage__details" aria-label="Details">
          {editing && editor ? (
            editor(() => setEditing(false))
          ) : (
            <>
              {editor && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditing(true)}
                >
                  <Pencil aria-hidden="true" />
                  Edit
                </Button>
              )}
              {details}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
