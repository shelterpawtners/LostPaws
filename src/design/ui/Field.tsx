import {
  cloneElement,
  isValidElement,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { CircleAlert, CircleHelp } from "lucide-react";

type ControlProps = {
  id?: string;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
};

type FieldProps = {
  label: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  /** One input, select or textarea. Field wires its id, description and invalid state. */
  children: ReactElement<ControlProps>;
  /** An in-field control after the input, such as a show-password toggle. */
  trailing?: ReactNode;
  className?: string;
  /** Expandable help: a toggle in the label row, text below it. */
  helpToggle?: { field: string; children: ReactNode };
};

/** Label above, help below, error with an icon; linked by aria-describedby. */
export function Field({
  label,
  help,
  error,
  children,
  trailing,
  className,
  helpToggle,
}: FieldProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const toggleHelpId = `${useId()}-toggle-help`;
  const auto = useId();
  const id =
    (isValidElement(children) && children.props.id) || `sp-field-${auto}`;
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [children.props["aria-describedby"], helpId, errorId]
      .filter(Boolean)
      .join(" ") || undefined;
  const control = cloneElement(children, {
    id,
    className: ["sp-field__control", children.props.className]
      .filter(Boolean)
      .join(" "),
    "aria-describedby": describedBy,
    "aria-invalid": error ? true : children.props["aria-invalid"],
  });
  return (
    <div className={["sp-field", className].filter(Boolean).join(" ")}>
      {helpToggle ? (
        <div className="sp-field__labelRow">
          <label className="sp-field__label" htmlFor={id}>
            {label}
          </label>
          <button
            type="button"
            className="fieldHelp"
            aria-label={`Help with ${helpToggle.field}`}
            aria-expanded={helpOpen}
            aria-controls={toggleHelpId}
            onClick={() => setHelpOpen((value) => !value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !helpOpen) return;
              event.stopPropagation();
              setHelpOpen(false);
            }}
          >
            <CircleHelp aria-hidden="true" />
          </button>
        </div>
      ) : (
        <label className="sp-field__label" htmlFor={id}>
          {label}
        </label>
      )}
      {helpToggle && (
        <p className="sp-field__help" id={toggleHelpId} hidden={!helpOpen}>
          {helpToggle.children}
        </p>
      )}
      {trailing ? (
        <span className="sp-field__group">
          {control}
          {trailing}
        </span>
      ) : (
        control
      )}
      {help && (
        <p className="sp-field__help" id={helpId}>
          {help}
        </p>
      )}
      {error && (
        <p className="sp-field__error" id={errorId}>
          <CircleAlert aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
