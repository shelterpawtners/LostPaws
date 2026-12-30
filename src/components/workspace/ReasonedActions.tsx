import { useId, useState } from "react";
import { Button, Field } from "../../design/ui";

export type Choice = {
  id: string;
  label: string;
  /** Heading of the reason step, naming the action and its target. */
  title: string;
  effect?: string;
  variant: "save" | "cancel" | "secondary";
  run: (reason: string) => PromiseLike<{ error: { message: string } | null }>;
  done: string;
};

/** Buttons that ask for a reason before anything changes. */
export function ReasonedActions({
  subject,
  choices,
  onDone,
  reasonLabel = "Reason",
  reasonHelp = "Kept in the record.",
  minReason = 3,
  reasonMissing = "Give a short reason.",
  backLabel = "Go back",
}: {
  subject: string;
  choices: Choice[];
  onDone: (message: string) => void;
  reasonLabel?: string;
  reasonHelp?: string;
  minReason?: number;
  reasonMissing?: string;
  backLabel?: string;
}) {
  const [picked, setPicked] = useState<Choice>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const titleId = useId();

  if (!picked)
    return (
      <div className="reasonedActions">
        {choices.map((choice) => (
          <Button
            key={choice.id}
            type="button"
            size="sm"
            variant={choice.variant}
            aria-label={`${choice.label}: ${subject}`}
            onClick={() => {
              setPicked(choice);
              setReason("");
              setProblem("");
            }}
          >
            {choice.label}
          </Button>
        ))}
      </div>
    );

  async function save(choice: Choice) {
    if (busy) return;
    const text = reason.trim();
    if (text.length < minReason) return setProblem(reasonMissing);
    setBusy(true);
    setProblem("");
    const { error } = await choice.run(text);
    setBusy(false);
    if (error) setProblem(error.message || "That could not be saved.");
    else {
      setPicked(undefined);
      onDone(choice.done);
    }
  }

  return (
    <form
      className="reasonedForm"
      aria-labelledby={titleId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(picked);
      }}
    >
      <p id={titleId}>
        <b>{picked.title}</b>
      </p>
      {picked.effect && <p>{picked.effect}</p>}
      <Field label={reasonLabel} help={reasonHelp} error={problem}>
        <textarea
          rows={2}
          maxLength={500}
          autoFocus
          value={reason}
          onChange={(event) => {
            setReason(event.currentTarget.value);
            setProblem("");
          }}
        />
      </Field>
      <div className="reasonedActions">
        <Button
          type="submit"
          size="sm"
          variant={picked.variant}
          disabled={busy}
        >
          {busy ? "Saving…" : picked.label}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => setPicked(undefined)}
        >
          {backLabel}
        </Button>
      </div>
    </form>
  );
}
