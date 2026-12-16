import { useEffect, useState } from "react";
import { Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { formatUsdMinor, givingCommitmentsEnabled } from "../../lib/giveback";
import "./Giving.css";

export type SettlementRow = {
  partner_name: string;
  recipient_name: string;
  recipient_designation: string | null;
  statement_month: string;
  accrued_minor: number;
  carried_in_minor: number;
  statement_minor: number;
  settlement_status:
    "due" | "rolled_to_quarter_end" | "credit_carried_forward" | "nothing_due";
  due_on: string | null;
  paid_minor: number;
  outstanding_minor: number;
};

const statusText: Record<SettlementRow["settlement_status"], string> = {
  due: "Due",
  rolled_to_quarter_end: "Rolls to quarter end (under $25)",
  credit_carried_forward: "Credit carried forward",
  nothing_due: "Nothing due",
};

/** Signed cents for the CSV, e.g. -1000 -> "-10.00". Integer arithmetic only. */
export function csvAmount(minor: number) {
  const value = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}

function money(minor: number) {
  return minor < 0 ? `−${formatUsdMinor(-minor)}` : formatUsdMinor(minor);
}

const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;

/** One line per Pawtner and recipient, for the Every.org bank transfer. */
export function settlementCsv(rows: SettlementRow[]) {
  const header = [
    "Pawtner",
    "Recipient",
    "Statement month",
    "This month (USD)",
    "Carried in (USD)",
    "Statement (USD)",
    "Status",
    "Due by",
    "Paid for this month (USD)",
    "Outstanding (USD)",
  ];
  const lines = rows.map((row) =>
    [
      row.partner_name,
      [row.recipient_name, row.recipient_designation].filter(Boolean).join(" "),
      row.statement_month,
      csvAmount(Number(row.accrued_minor)),
      csvAmount(Number(row.carried_in_minor)),
      csvAmount(Number(row.statement_minor)),
      statusText[row.settlement_status],
      row.due_on ?? "",
      csvAmount(Number(row.paid_minor)),
      csvAmount(Number(row.outstanding_minor)),
    ]
      .map(cell)
      .join(","),
  );
  return [header.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
}

export function SettlementTable({ rows }: { rows: SettlementRow[] }) {
  if (rows.length === 0) return <p>No give-back pledges for this month.</p>;
  return (
    <div
      className="giveBackTableWrap"
      // Scrolls sideways on phones, so it must be reachable by keyboard.
      tabIndex={0}
      role="region"
      aria-label="Statement table"
    >
      <table className="giveBackTable">
        <caption>Monthly give-back statement</caption>
        <thead>
          <tr>
            <th scope="col">Pawtner</th>
            <th scope="col">Recipient</th>
            <th scope="col">Statement</th>
            <th scope="col">Status</th>
            <th scope="col">Due by</th>
            <th scope="col">Outstanding</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.partner_name}|${row.recipient_name}`}>
              <th scope="row">{row.partner_name}</th>
              <td>
                {[row.recipient_name, row.recipient_designation]
                  .filter(Boolean)
                  .join(" ")}
              </td>
              <td>
                {money(Number(row.statement_minor))}
                {Number(row.carried_in_minor) !== 0 && (
                  <small>
                    {" "}
                    (includes {money(Number(row.carried_in_minor))} carried in)
                  </small>
                )}
              </td>
              <td>{statusText[row.settlement_status]}</td>
              <td>{row.due_on ?? "—"}</td>
              <td>{money(Number(row.outstanding_minor))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function lastMonth() {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Detroit",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
  const [year, month] = today.split("-").map(Number);
  return month === 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, "0")}`;
}

/**
 * Admin, read-only (2A, 1A): who owes what to Every.org for a month. Pawtners
 * pay Every.org themselves; there is no payment integration and ShelterPawtners
 * never holds money.
 */
export function GiveBackSettlementReport() {
  const [month, setMonth] = useState(lastMonth);
  const [rows, setRows] = useState<SettlementRow[]>();
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!givingCommitmentsEnabled || !supabase || !/^\d{4}-\d{2}$/.test(month))
      return;
    let current = true;
    setRows(undefined);
    setProblem("");
    void supabase
      .rpc("giveback_settlement_report", { p_month: `${month}-01` })
      .then(({ data, error }) => {
        if (!current) return;
        if (error) setProblem("The statement could not be loaded.");
        else setRows((data as SettlementRow[]) ?? []);
      });
    return () => {
      current = false;
    };
  }, [month]);

  if (!givingCommitmentsEnabled) return null;

  function download() {
    if (!rows) return;
    const url = URL.createObjectURL(
      new Blob([settlementCsv(rows)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `give-back-statement-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      className="panel giveBackReport"
      aria-labelledby="give-back-report"
    >
      <h2 id="give-back-report">Give-back settlement</h2>
      <p>
        Statements of $25 or more are due by the 10th of the next month. Smaller
        amounts roll to the quarter end. Pawtners pay Every.org by bank
        transfer.
      </p>
      <Field label="Statement month">
        <input
          type="month"
          value={month}
          onChange={(event) => setMonth(event.target.value)}
        />
      </Field>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading the statement…</p>}
      {rows && (
        <>
          <SettlementTable rows={rows} />
          {rows.length > 0 && (
            <Button type="button" variant="secondary" onClick={download}>
              Download CSV
            </Button>
          )}
        </>
      )}
    </section>
  );
}
