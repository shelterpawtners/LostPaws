import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Field } from "../design/ui";

export function PasswordField({
  label,
  name,
  required = false,
  minLength,
  autoComplete,
  enterKeyHint,
  toggleName = "password",
}: {
  label: string;
  name: string;
  required?: boolean;
  minLength?: number;
  autoComplete?: string;
  enterKeyHint?: InputHTMLAttributes<HTMLInputElement>["enterKeyHint"];
  /** Tells the show buttons apart when a form has two password fields. */
  toggleName?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      label={label}
      trailing={
        <button
          type="button"
          className="sp-field__trailing"
          onClick={() => setVisible((v) => !v)}
          aria-label={`${visible ? "Hide" : "Show"} ${toggleName}`}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      }
    >
      <input
        name={name}
        type={visible ? "text" : "password"}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        enterKeyHint={enterKeyHint}
      />
    </Field>
  );
}
