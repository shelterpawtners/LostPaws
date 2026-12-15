import { useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "../design/ui";
import "./form-steps.css";

/**
 * Step navigation for a long form.
 *
 * `tabs` (default): every step is a button, with Previous and Next.
 * `progress`: a numbered wizard. It shows "Step N of M"; from 1024 px it
 * also lists the steps, and only steps up to `reachable` can be opened.
 * The form owns Back and Continue, so the wizard has no Previous or Next.
 */
export function FormSteps({
  label,
  steps,
  current,
  onChange,
  disabled,
  variant = "tabs",
  reachable,
}: {
  label: string;
  steps: { id: string; label: string }[];
  current: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  variant?: "tabs" | "progress";
  /** progress only: the highest step index that can be opened. */
  reachable?: number;
}) {
  const navigation = useRef<HTMLElement>(null);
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

  if (variant === "progress") {
    const open = reachable ?? index;
    return (
      // A div, not <nav>: the site styles bare nav elements as the phone menu.
      <div
        role="navigation"
        ref={(element) => {
          navigation.current = element;
        }}
        className="formSteps formSteps--progress"
        aria-label={label}
      >
        <p className="formStepsCount">
          Step {index + 1} of {steps.length}
          <span aria-hidden="true"> · </span>
          <span className="formStepsCurrent">{steps[index]?.label}</span>
        </p>
        <ol>
          {steps.map(({ id, label }, position) => {
            const content = (
              <>
                <span className="formStepsMarker" aria-hidden="true">
                  {position < index ? <Check /> : position + 1}
                </span>
                <span>{label}</span>
              </>
            );
            return (
              <li
                key={id}
                className={
                  position < index
                    ? "formStepsItem formStepsItem--done"
                    : "formStepsItem"
                }
              >
                {position === index || position > open ? (
                  <span
                    className="formStepsLabel"
                    aria-current={position === index ? "step" : undefined}
                  >
                    {content}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="formStepsLabel formStepsLink"
                    disabled={disabled}
                    onClick={() => onChange(id)}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <div
      role="navigation"
      ref={(element) => {
        navigation.current = element;
      }}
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
