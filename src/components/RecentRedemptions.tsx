import { useCallback, useEffect, useRef, useState } from "react";
import type { Database } from "../../supabase/types/database";
import { Badge, Button, Card } from "../design/ui";
import { benefitDescription } from "../lib/offer-benefits";
import { supabase } from "../lib/supabase";
import { calendarDay } from "../lib/detroit-month";
import { FormStatus } from "./FormStatus";
import { MonthlyRedemptionReport } from "./giving/MonthlyRedemptionReport";
import { ReverseRedemptionForm } from "./ReverseRedemptionForm";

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

/** Owners, administrators and publishers can undo a mistake; the server sends
 * everyone else an empty list, so counter staff do not see this section. */
export function RecentRedemptions({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<Redemption[]>([]);
  const [failed, setFailed] = useState(false);
  const [reversing, setReversing] = useState("");
  const [message, setMessage] = useState("");
  const [changes, setChanges] = useState(0);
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
      <p>
        Reverse a redemption only for a mistake or a full refund. After a
        partial refund it stays used. You can reverse a redemption for 30 days.
        After that month is billed, it becomes a credit on your next statement.
        A shelter pledge you already paid stays with the shelter.
      </p>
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
              <ReverseRedemptionForm
                redemption={row}
                onCancel={() => close()}
                onDone={() => {
                  close("Redemption reversed.");
                  setChanges((count) => count + 1);
                  void load();
                }}
              />
            ) : row.can_reverse === false ? (
              <p>
                This could be reversed through{" "}
                {calendarDay(row.reversible_through)}. For a later correction,
                contact ShelterPawtners.
              </p>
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
      <MonthlyRedemptionReport refreshKey={changes + refreshKey} />
    </section>
  );
}
