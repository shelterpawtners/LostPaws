import { Button } from "../../design/ui";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { actionError } from "../../lib/passport-lifecycle";
import { FormStatus } from "../FormStatus";

export function useLifecycleAction(permission: string) {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState({
    message: "",
    isError: false,
    stale: false,
  });

  function clear() {
    setResult({ message: "", isError: false, stale: false });
  }

  function problem(message: string) {
    setResult({
      message,
      isError: true,
      stale: false,
    });
  }

  async function run(action: () => Promise<string | void>) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    clear();
    try {
      const message = await action();
      if (message)
        setResult({
          message,
          isError: false,
          stale: false,
        });
    } catch (error) {
      const refusal = actionError(error, permission);
      setResult({
        ...refusal,
        isError: true,
      });
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { run, problem, clear, pending, result };
}

export function ActionFeedback({
  action,
  reload,
  reloadLabel = "Reload details",
}: {
  action: ReturnType<typeof useLifecycleAction>;
  reload?: () => void;
  reloadLabel?: string;
}) {
  return (
    <>
      <FormStatus
        message={action.result.message}
        isError={action.result.isError}
      />
      {action.result.stale && reload && (
        <Button
          variant="secondary"
          type="button"
          onClick={() => {
            action.clear();
            reload();
          }}
        >
          {reloadLabel}
        </Button>
      )}
    </>
  );
}

export function ConfirmAction({
  label,
  children,
  confirm,
  onConfirm,
  pending,
  contextId,
}: {
  label: string;
  children: ReactNode;
  confirm: string;
  onConfirm: () => void;
  pending: boolean;
  contextId?: string;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={disclosure} className="gfAccordion lifecycleConfirm">
      <summary aria-describedby={contextId}>{label}</summary>
      <div className="gfAccordionBody lifecycleStack">
        <p>{children}</p>
        <Button
          variant="secondary"
          type="button"
          aria-describedby={contextId}
          onClick={onConfirm}
          disabled={pending}
        >
          {confirm}
        </Button>
        <Button
          variant="cancel"
          type="button"
          onClick={() => {
            const details = disclosure.current;
            if (!details) return;
            details.open = false;
            details.querySelector("summary")?.focus();
          }}
        >
          Cancel
        </Button>
      </div>
    </details>
  );
}
