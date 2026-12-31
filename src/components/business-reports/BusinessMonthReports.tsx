import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "../../design/ui";
import {
  detroitDay,
  monthName,
  type BusinessReportsApi,
  type MonthReport,
  type ReportLine,
  type ReportState,
} from "./api";
import "./business-reports.css";

const STATE_LABEL: Record<ReportState, string> = {
  open: "Response due",
  warning_due: "No response, late warning",
  late: "30 days past due",
  suspension_pending: "Suspension pending",
  suspended: "Suspended",
  submitted: "Submitted",
};

function lineStatus(line: ReportLine) {
  if (line.redemption_status === "reversed")
    return "Reversed, removed from the report";
  if (line.review_outcome === "upheld")
    return "Dispute upheld, removed from the report";
  if (line.review_outcome === "rejected")
    return "Dispute rejected, stays on the report";
  if (line.answer === "disputed")
    return `${line.is_late ? "Late dispute" : "Disputed"}, under review`;
  return line.answer === "confirmed" ? "Confirmed" : "No response";
}

export function BusinessMonthReports({
  api,
  organizationId,
}: {
  api: BusinessReportsApi;
  organizationId: string;
}) {
  const [reports, setReports] = useState<MonthReport[] | null>(null);
  const [month, setMonth] = useState("");
  const [lines, setLines] = useState<ReportLine[] | null>(null);
  const [disputing, setDisputing] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const next = await api.listReports(organizationId);
      setReports(next);
      const open = month || next.find((r) => r.state !== "submitted")?.month;
      const shown = open || next[0]?.month || "";
      if (shown !== month) setMonth(shown);
      setLines(shown ? await api.listLines(organizationId, shown) : []);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, organizationId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(command: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await command();
      setDisputing("");
      setNote("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const report = reports?.find((r) => r.month === month);

  return (
    <section className="business-reports" aria-labelledby="month-reports-title">
      <h2 id="month-reports-title">Monthly redemption reports</h2>
      <p>
        Check each redemption from the month, then submit the report. Confirm
        the ones that happened and dispute the ones that did not.
      </p>
      {error && <p role="alert">{error}</p>}
      {!reports && !error && <p role="status">Loading reports.</p>}
      {reports?.length === 0 && <p>No report is due yet.</p>}
      {reports && reports.length > 0 && (
        <label className="business-reports__month">
          Month
          <select
            value={month}
            onChange={(e) => {
              setLines(null);
              setError("");
              setDisputing("");
              setMonth(e.target.value);
            }}
          >
            {reports.map((r) => (
              <option key={r.month} value={r.month}>
                {monthName(r.month)}: {STATE_LABEL[r.state]}
              </option>
            ))}
          </select>
        </label>
      )}
      {report && (
        <p role="status">
          <strong>{STATE_LABEL[report.state]}.</strong>{" "}
          {report.redemption_count}{" "}
          {report.redemption_count === 1 ? "redemption" : "redemptions"} in the
          month, {report.counted_count} on this report,{" "}
          {report.unanswered_count} with no response.
          {report.submitted_at &&
            ` Submitted ${detroitDay(report.submitted_at)}.`}
        </p>
      )}
      {report && lines && (
        <>
          <ul className="business-reports__list">
            {lines.map((line) => {
              const locked =
                line.redemption_status === "reversed" ||
                line.review_outcome !== null;
              const name = `${line.offer_title}, ${detroitDay(line.redeemed_at)}`;
              return (
                <li key={line.redemption_id}>
                  <p>
                    <strong>{name}</strong>
                    <br />
                    {lineStatus(line)}
                    {line.answer === "disputed" &&
                      line.answer_note &&
                      `: ${line.answer_note}`}
                  </p>
                  {!locked && disputing !== line.redemption_id && (
                    <div className="business-reports__actions">
                      {line.answer !== "confirmed" && (
                        <Button
                          type="button"
                          disabled={busy}
                          aria-label={`Confirm ${name}`}
                          onClick={() =>
                            void act(() =>
                              api.answerLine(
                                organizationId,
                                line.redemption_id,
                                "confirmed",
                              ),
                            )
                          }
                        >
                          Confirm
                        </Button>
                      )}
                      {line.answer !== "disputed" && (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          aria-label={`Dispute ${name}`}
                          onClick={() => {
                            setDisputing(line.redemption_id);
                            setNote("");
                          }}
                        >
                          Dispute
                        </Button>
                      )}
                    </div>
                  )}
                  {disputing === line.redemption_id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!note.trim()) {
                          setError("Say what is wrong with this redemption.");
                          return;
                        }
                        void act(() =>
                          api.answerLine(
                            organizationId,
                            line.redemption_id,
                            "disputed",
                            note.trim(),
                          ),
                        );
                      }}
                    >
                      <Field label="What is wrong?">
                        <input
                          value={note}
                          maxLength={1000}
                          onChange={(e) => setNote(e.target.value)}
                        />
                      </Field>
                      <div className="business-reports__actions">
                        <Button type="submit" disabled={busy}>
                          Send dispute
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setDisputing("")}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
          {report.state !== "submitted" && (
            <Button
              type="button"
              disabled={busy || report.unanswered_count > 0}
              onClick={() =>
                void act(() => api.submitReport(organizationId, report.month))
              }
            >
              Submit {monthName(report.month)} report
            </Button>
          )}
        </>
      )}
    </section>
  );
}
