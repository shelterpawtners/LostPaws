import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "../../design/ui";
import {
  detroitDay,
  monthName,
  type BusinessReportsApi,
  type QueueItem,
} from "./api";
import "./business-reports.css";

export function AdminReportQueue({ api }: { api: BusinessReportsApi }) {
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(await api.queue());
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(key: string, command: (note: string) => Promise<void>) {
    const note = notes[key]?.trim() ?? "";
    if (!note) {
      setError("Add a note first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await command(note);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="business-reports" aria-labelledby="report-queue-title">
      <h2 id="report-queue-title">Report disputes and suspensions</h2>
      {error && <p role="alert">{error}</p>}
      {!items && !error && <p role="status">Loading the queue.</p>}
      {items?.length === 0 && <p>Nothing needs review.</p>}
      <ul className="business-reports__list">
        {items?.map((item) => {
          const key = `${item.organization_id}:${item.month}:${item.redemption_id ?? "suspension"}`;
          const name = `${item.business_name}, ${monthName(item.month)}`;
          const redemptionId = item.redemption_id;
          return (
            <li key={key}>
              <p>
                <strong>{name}</strong>
                <br />
                {item.item_kind === "dispute"
                  ? `${item.is_late ? "Late dispute" : "Dispute"} sent ${detroitDay(item.opened_at)}: ${item.note ?? ""}`
                  : item.state === "suspended"
                    ? "Suspended"
                    : "Suspension pending. No warning has been delivered, so the business is not suspended."}
              </p>
              {item.state !== "pending" && (
                <>
                  <Field label={`Note for ${name}`}>
                    <input
                      value={notes[key] ?? ""}
                      maxLength={1000}
                      onChange={(e) =>
                        setNotes({ ...notes, [key]: e.target.value })
                      }
                    />
                  </Field>
                  <div className="business-reports__actions">
                    {item.item_kind === "dispute" && redemptionId ? (
                      <>
                        <Button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void act(key, (note) =>
                              api.resolveDispute(redemptionId, "upheld", note),
                            )
                          }
                        >
                          Uphold dispute
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            void act(key, (note) =>
                              api.resolveDispute(
                                redemptionId,
                                "rejected",
                                note,
                              ),
                            )
                          }
                        >
                          Reject dispute
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act(key, (note) =>
                            api.liftSuspension(
                              item.organization_id,
                              item.month,
                              note,
                            ),
                          )
                        }
                      >
                        Lift suspension
                      </Button>
                    )}
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
