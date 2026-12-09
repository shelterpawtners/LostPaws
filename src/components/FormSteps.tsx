import { useRef, type ReactNode } from "react";
import { Button } from "../design/ui";
import "./form-steps.css";

export function FormSteps({
  label,
  steps,
  current,
  onChange,
  disabled,
}: {
  label: string;
  steps: { id: string; label: string }[];
  current: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const navigation = useRef<HTMLDivElement>(null);
  const index = steps.findIndex(({ id }) => id === current);
  function go(id: string) {
    onChange(id);
    requestAnimationFrame(() => {
      const panel =
        navigation.current?.parentElement?.querySelector<HTMLElement>(
          `[data-form-step="${id}"] h2`,
        );
      panel?.focus();
    });
  }

  return (
    <div
      role="navigation"
      ref={navigation}
      className="formSteps"
      aria-label={label}
    >
      <ol>
        {steps.map(({ id, label }) => (
          <li key={id}>
            <Button
              type="button"
              variant="secondary"
              aria-current={id === current ? "step" : undefined}
              disabled={disabled}
              onClick={() => go(id)}
            >
              {label}
            </Button>
          </li>
        ))}
      </ol>
      <div className="formStepNavigation">
        {index > 0 && (
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            onClick={() => go(steps[index - 1].id)}
          >
            Previous step
          </Button>
        )}
        {index < steps.length - 1 && (
          <Button
            type="button"
            variant="primary"
            disabled={disabled}
            onClick={() => go(steps[index + 1].id)}
          >
            Next step
          </Button>
        )}
      </div>
    </div>
  );
}

export function FormStep({
  id,
  current,
  title,
  children,
}: {
  id: string;
  current: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="formStep" data-form-step={id} hidden={current !== id}>
      <h2 tabIndex={-1}>{title}</h2>
      {children}
    </section>
  );
}
