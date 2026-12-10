import { ActionButton } from "../ActionButton";
import { useId, useRef, type ReactNode } from "react";
import { AlertCircle, Tag } from "lucide-react";
import type { MarketplaceAudience } from "../../lib/marketplace-audience";
import { LoadingState } from "../LoadingState";
import { BreathingMarkArt } from "../../design/ui";
import "./marketplace-j1.css";

const channels = [
  { value: "all", label: "All offers" },
  { value: "pet", label: "For Pets" },
  { value: "rave", label: "For People" },
] as const;

export function ChannelSwitch({
  value,
  onChange,
}: {
  value: MarketplaceAudience;
  onChange: (value: MarketplaceAudience) => void;
}) {
  const name = useId();
  return (
    <fieldset className="marketChannel">
      <legend className="srOnly">Marketplace audience</legend>
      {channels.map(({ value: channel, label }) => (
        <label key={channel}>
          <input
            type="radio"
            name={name}
            value={channel}
            checked={channel === value}
            onChange={() => onChange(channel)}
          />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function ChoiceSheet({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="marketButton marketButtonSecondary"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className="marketSheet"
        aria-labelledby={titleId}
        onClose={() => trigger.current?.focus()}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const controls = event.currentTarget.querySelectorAll<HTMLElement>(
            "button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href]",
          );
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (
            event.shiftKey
              ? document.activeElement === first
              : document.activeElement === last
          ) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }}
      >
        <div className="marketSheetHeading">
          <h2 id={titleId}>{label}</h2>
          <form method="dialog">
            <ActionButton
              variant="cancel"
              type="submit"
              className="marketButton marketButtonSecondary"
            >
              Close
            </ActionButton>
          </form>
        </div>
        {children}
      </dialog>
    </>
  );
}

export function StateBlock(
  props:
    | { state: "loading"; title: string }
    | { state: "empty"; title: string; children?: ReactNode }
    | { state: "error"; title: string; retry: () => void },
) {
  return (
    <div className="marketState">
      {props.state === "loading" ? (
        <LoadingState>{props.title}</LoadingState>
      ) : props.state === "error" ? (
        <>
          <div role="alert">
            <AlertCircle aria-hidden="true" />
            <h2>{props.title}</h2>
          </div>
          <button
            type="button"
            className="marketButton marketButtonSecondary"
            onClick={props.retry}
          >
            Retry
          </button>
        </>
      ) : (
        <>
          <BreathingMarkArt />
          <h2>{props.title}</h2>
          {props.children}
        </>
      )}
    </div>
  );
}

export function StatusChip({ children }: { children: ReactNode }) {
  return (
    <span className="marketStatusChip">
      <Tag size={14} aria-hidden="true" />
      {children}
    </span>
  );
}

export function StickyAction({ children }: { children: ReactNode }) {
  return <div className="marketStickyAction">{children}</div>;
}

export function StepProgress({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label: string;
}) {
  return (
    <progress
      className="marketStepProgress"
      value={current}
      max={total}
      aria-label={"Step " + current + " of " + total + ": " + label}
    />
  );
}
