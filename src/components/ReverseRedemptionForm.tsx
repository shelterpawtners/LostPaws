import { useEffect, useRef, useState } from "react";
import { Button, Field } from "../design/ui";
import { supabase } from "../lib/supabase";
import { FormStatus } from "./FormStatus";
import "./redemption-flow.css";

export function ReverseRedemptionForm({
  redemption,
  onDone,
  onCancel,
}: {
  redemption: { redemption_id: string; offer_title: string };
  onDone: () => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.querySelector("input")?.focus(), []);

  async function reverse() {
    if (!supabase || inFlight.current) return;
    if (reason.trim().length < 3) {
      setError("Say what went wrong, in at least 3 characters.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const { error: refusal } = await supabase.rpc("reverse_redemption", {
        p_redemption_id: redemption.redemption_id,
        p_reason: reason.trim(),
      });
      // Already reversed elsewhere: the list shows it.
      if (!refusal || refusal.hint === "not_confirmed") onDone();
      else if (refusal.hint === "reversal_closed")
        setError(
          "The 30 days to reverse this redemption have passed. Contact ShelterPawtners for a correction.",
        );
      else setError("We couldn’t reverse this redemption. Please try again.");
    } catch {
      setError("We couldn’t reverse this redemption. Please try again.");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <form
      ref={form}
      className="redemptionReverse"
      aria-label={`Reverse ${redemption.offer_title}`}
      onSubmit={(event) => {
        event.preventDefault();
        void reverse();
      }}
    >
      <p>
        Only for a mistake or a full refund. The record stays, marked as
        reversed with your name and reason. The customer’s code stays used. If
        the month is already billed, it becomes a credit on your next statement.
        A shelter pledge you already paid stays with the shelter.
      </p>
      <Field
        label="Reason"
        help="For example: wrong customer, or sale fully refunded."
      >
        <input
          value={reason}
          maxLength={300}
          disabled={busy}
          autoComplete="off"
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {error && <FormStatus message={error} isError />}
      <div className="redemptionReverseActions">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Reversing…" : "Reverse redemption"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          Keep it
        </Button>
      </div>
    </form>
  );
}
