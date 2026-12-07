import { ActionButton } from "../ActionButton";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { actionError, copyReview } from "../../lib/passport-lifecycle";
import { FormStatus } from "../FormStatus";

export function useLifecycleAction(permission: string, reviewCopy = false) {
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
      message: reviewCopy ? copyReview(message) : message,
      isError: true,
      stale: false,
    });
  }

  async function run(
    action: () => Promise<string | void>,
    markRefusalForCopyReview = false,
  ) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    clear();
    try {
      const message = await action();
      if (message)
        setResult({
          message: reviewCopy ? copyReview(message) : message,
          isError: false,
          stale: false,
        });
    } catch (error) {
      const refusal = actionError(error, permission);
      setResult({
        ...refusal,
        message:
          reviewCopy ||
          (markRefusalForCopyReview && /deceased/i.test(refusal.message))
            ? copyReview(refusal.message)
            : refusal.message,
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
  reviewCopy = false,
}: {
  action: ReturnType<typeof useLifecycleAction>;
  reload?: () => void;
  reviewCopy?: boolean;
}) {
  return (
    <>
      <FormStatus
        message={action.result.message}
        isError={action.result.isError}
      />
      {action.result.stale && reload && (
        <button
          className="btn quiet"
          type="button"
          onClick={() => {
            action.clear();
            reload();
          }}
        >
          {reviewCopy ? copyReview("Reload report") : "Reload details"}
        </button>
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
  reviewCopy = false,
}: {
  label: string;
  children: ReactNode;
  confirm: string;
  onConfirm: () => void;
  pending: boolean;
  contextId?: string;
  reviewCopy?: boolean;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={disclosure} className="gfAccordion lifecycleConfirm">
      <summary aria-describedby={contextId}>{label}</summary>
      <div className="gfAccordionBody lifecycleStack">
        <p>{children}</p>
        <button
          className="btn quiet"
          type="button"
          aria-describedby={contextId}
          onClick={onConfirm}
          disabled={pending}
        >
          {confirm}
        </button>
        <ActionButton
          variant="cancel"
          className="btn quiet"
          type="button"
          onClick={() => {
            const details = disclosure.current;
            if (!details) return;
            details.open = false;
            details.querySelector("summary")?.focus();
          }}
        >
          {reviewCopy ? copyReview("Cancel") : "Cancel"}
        </ActionButton>
      </div>
    </details>
  );
}
