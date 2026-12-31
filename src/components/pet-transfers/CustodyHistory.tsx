import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { day } from "../shelter-adoptions/shared";
import "./pet-transfers.css";

type Step = {
  step_no: number;
  holder_kind: "shelter" | "foster" | "guardian";
  holder_label: string;
  started_at: string;
  ended_at: string | null;
  end_reason: string | null;
  is_current: boolean;
};

const why: Record<string, string> = {
  adopted: "Adopted",
  withdrawn: "Withdrawn",
  returned: "Returned to the shelter",
  rehomed: "Moved to a new Guardian",
  transferred: "Transferred",
};

// Foster dates are calendar days, stored as midnight UTC.
const when = (step: Step, value: string) =>
  day(step.holder_kind === "foster" ? value.slice(0, 10) : value);

/** Every home a pet has had, in order. The database names no person. */
export function CustodyHistory({ petId }: { petId: string }) {
  const [steps, setSteps] = useState<Step[] | null>();

  useEffect(() => {
    let current = true;
    void supabase!
      .rpc("pet_custody_history", { p_pet_id: petId })
      .then(({ data, error }) => {
        if (current) setSteps(error ? null : ((data ?? []) as Step[]));
      });
    return () => {
      current = false;
    };
  }, [petId]);

  if (steps === undefined) return <p role="status">Loading history…</p>;
  if (steps === null)
    return <p role="alert">We couldn’t load the history. Try again.</p>;
  if (steps.length === 0) return <p>No history yet.</p>;
  return (
    <ol className="custodyHistory" aria-label="Custody history">
      {steps.map((step) => (
        <li key={step.step_no}>
          <strong>{step.holder_label}</strong>
          <span>
            {when(step, step.started_at)}
            {" to "}
            {step.ended_at ? when(step, step.ended_at) : "now"}
          </span>
          {step.end_reason && why[step.end_reason] && (
            <span>{why[step.end_reason]}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
