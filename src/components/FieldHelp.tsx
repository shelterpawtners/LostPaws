import { CircleHelp } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export function FieldHelp({
  field,
  children,
}: {
  field: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <div className="fieldHelpPanel">
      <button
        type="button"
        className="fieldHelp"
        aria-label={`Help with ${field}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open) return;
          event.stopPropagation();
          setOpen(false);
        }}
      >
        <CircleHelp aria-hidden="true" />
      </button>
      <p id={id} hidden={!open}>
        {children}
      </p>
    </div>
  );
}
