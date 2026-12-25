import { useCallback, useEffect, useRef, useState } from "react";
import type { Database } from "../../supabase/types/database";
import { Badge, Button, Card, Field } from "../design/ui";
import { benefitDescription } from "../lib/offer-benefits";
import { supabase } from "../lib/supabase";
import { FormStatus } from "./FormStatus";

type Redemption =
  Database["public"]["Functions"]["business_redemptions"]["Returns"][number];

function when(value: string | null) {
  return value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Date unavailable";
}

function ReverseForm({
  redemption,
  onDone,
  onCancel,
}: {
  redemption: Redemption;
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
        The record stays, marked as reversed with your name and reason. The
        customer’s code stays used.
      </p>
      <Field label="Reason" help="For example: wrong customer, or sale voided.">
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

/** Owners, administrators and publishers can undo a mistake; the server sends
 * everyone else an empty list, so counter staff do not see this section. */
export function RecentRedemptions({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<Redemption[]>([]);
  const [failed, setFailed] = useState(false);
  const [reversing, setReversing] = useState("");
  const [message, setMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc("business_redemptions", {
      p_limit: 20,
    });
    setFailed(Boolean(error));
    if (!error) setRows(data ?? []);
  }, []);
  useEffect(() => {
    setMessage("");
    void load();
  }, [load, refreshKey]);

  function close(note = "") {
    setReversing("");
    setMessage(note);
    heading.current?.focus();
  }

  if (failed)
    return (
      <p role="status">
        Recent redemptions could not load.{" "}
        <Button type="button" variant="ghost" size="sm" onClick={load}>
          Retry
        </Button>
      </p>
    );
  if (!rows.length) return null;
  return (
    <section
      className="redemptionRecent"
      aria-labelledby="recent-redemptions-heading"
    >
      <h2 id="recent-redemptions-heading" ref={heading} tabIndex={-1}>
        Recent redemptions
      </h2>
      <FormStatus message={message} />
      <ul>
        {rows.map((row) => (
          <Card as="li" key={row.redemption_id}>
            <div className="redemptionRecentHead">
              <strong>{row.offer_title}</strong>
              <Badge tone={row.status === "reversed" ? "neutral" : "success"}>
                {row.status === "reversed" ? "Reversed" : "Used"}
              </Badge>
            </div>
            <p>
              {[
                benefitDescription(row.benefit),
                row.business_name,
                when(row.confirmed_at),
                row.confirmed_by_name && `by ${row.confirmed_by_name}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {row.status === "reversed" ? (
              <p>
                Reversed {when(row.reversed_at)}
                {row.reversal_reason && `: ${row.reversal_reason}`}
              </p>
            ) : reversing === row.redemption_id ? (
              <ReverseForm
                redemption={row}
                onCancel={() => close()}
                onDone={() => {
                  close("Redemption reversed.");
                  void load();
                }}
              />
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={`Reverse ${row.offer_title}, ${when(row.confirmed_at)}`}
                onClick={() => {
                  setMessage("");
                  setReversing(row.redemption_id);
                }}
              >
                Reverse
              </Button>
            )}
          </Card>
        ))}
      </ul>
    </section>
  );
}
