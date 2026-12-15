import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button, buttonClass } from "../design/ui";
import "./account-section-nav.css";

export type AccountSectionNavItem = {
  id: string;
  label: string;
  icon?: ReactNode;
};

type AccountSectionNavProps = {
  items: AccountSectionNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  footer?: ReactNode;
  label: string;
};

export function AccountSectionNav({
  items,
  activeId,
  onSelect,
  footer,
  label,
}: AccountSectionNavProps) {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const activeItem = items.find((item) => item.id === activeId) || items[0];

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // An empty menu would announce an unnamed toggle; callers show their own
  // empty state instead.
  if (items.length === 0) return null;

  return (
    <div className="accountSectionNav" role="navigation" aria-label={label}>
      <button
        type="button"
        ref={toggleRef}
        className={buttonClass({
          variant: "secondary",
          className: "accountSectionNavToggle",
        })}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
      >
        {activeItem?.icon}
        <span className="accountSectionNavToggleLabel">
          {activeItem?.label}
        </span>
        <ChevronDown className="accountSectionNavChevron" aria-hidden="true" />
      </button>
      <div className="accountSectionNavList" id={listId} data-open={open}>
        {items.map((item) => (
          <Button
            variant="secondary"
            key={item.id}
            type="button"
            className="accountSectionNavItem"
            aria-current={item.id === activeId ? "true" : undefined}
            onClick={() => {
              onSelect(item.id);
              // Closing the phone menu hides the focused item, so hand focus
              // back to the toggle. On wider screens the list never "opens".
              if (open) toggleRef.current?.focus();
              setOpen(false);
            }}
          >
            {item.icon}
            {item.label}
          </Button>
        ))}
      </div>
      {footer ? <div className="accountSectionNavFooter">{footer}</div> : null}
    </div>
  );
}
