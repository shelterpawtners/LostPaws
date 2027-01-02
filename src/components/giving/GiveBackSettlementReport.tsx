import { useEffect, useState } from "react";
import { Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { downloadCsv, toCsv } from "../../lib/csv";
import { detroitMonth } from "../../lib/detroit-month";
import { formatUsdMinor, givingCommitmentsEnabled } from "../../lib/giveback";
import { ReasonedActions } from "../workspace";
import { CompanyFeeReport } from "./CompanyFeeReport";
import { MonthlyRedemptionReport } from "./MonthlyRedemptionReport";
import { PaymentList } from "./PaymentList";
import {
  loadPayments,
  nextSteps,
  type PaymentStep,
  type PledgePayment,
} from "./pledge-payments";
import "./Giving.css";

export type SettlementRow = {
  partner_organization_id: string;
  donation_recipient_id: string;
  partner_name: string;
  recipient_name: string;
  recipient_designation: string | null;
  statement_month: string;
  accrued_minor: number;
  carried_in_minor: number;
  statement_minor: number;
  settlement_status:
    "due" | "credit_carried_forward" | "nothing_due" | "waiting_for_shelter";
  due_on: string | null;
  paid_minor: number;
  outstanding_minor: number;
};

const statusText: Record<SettlementRow["settlement_status"], string> = {
  due: "Due",
  credit_carried_forward: "Credit carried forward",
  nothing_due: "Nothing due",
  waiting_for_shelter: "Waiting for the shelter to be able to receive it",
};

/** Signed cents for the CSV, e.g. -1000 -> "-10.00". Integer arithmetic only. */
export function csvAmount(minor: number) {
  const value = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}

function money(minor: number) {
  return minor < 0 ? `−${formatUsdMinor(-minor)}` : formatUsdMinor(minor);
}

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
  const lines = rows.map((row) => [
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
  ]);
  return toCsv([header, ...lines]);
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

const stepActions: Partial<
  Record<
    PaymentStep,
    { label: string; title: string; effect: string; done: string }
  >
> = {
  granted: {
    label: "Mark as sent on",
    title: "Mark this payment as sent on to the charity",
    effect: "Do this when Every.org shows that it paid the charity.",
    done: "Marked as sent on.",
  },
  confirmed_by_recipient: {
    label: "Mark as received",
    title: "Mark this payment as received by the charity",
    effect:
      "Do this only after the charity confirms it got the money. It then counts as given and can’t be changed.",
    done: "Marked as received.",
  },
  voided: {
    label: "Remove",
    title: "Remove this payment",
    effect:
      "Use this for a payment recorded by mistake. The amount is owed again, and the record is kept.",
    done: "The payment is removed.",
  },
};

/** Follows each recorded payment until the charity confirms it. */
function SettlementPayments({
  payments,
  rows,
  onDone,
}: {
  payments: PledgePayment[];
  rows: SettlementRow[];
  onDone: (message: string) => void;
}) {
  return (
    <>
      <h3>Payments businesses recorded</h3>
      {payments.length === 0 && <p>None for this month.</p>}
      <PaymentList
        payments={payments}
        nameOf={(payment) => {
          const row = rows.find(
            (r) =>
              r.partner_organization_id === payment.partner_organization_id &&
              r.donation_recipient_id === payment.donation_recipient_id,
          );
          return row ? `${row.partner_name}, for ${row.recipient_name}` : "";
        }}
        actions={(payment) => (
          <ReasonedActions
            key={payment.step}
            subject={`${formatUsdMinor(payment.amount_minor)}, ${payment.evidence_reference}`}
            reasonLabel="Proof or reason"
            reasonHelp="Such as a receipt number or the date of the charity’s email. Kept in the record."
            onDone={onDone}
            choices={nextSteps(payment.step).map((step) => {
              const action = stepActions[step]!;
              return {
                id: step,
                ...action,
                variant: step === "voided" ? "cancel" : "save",
                run: (note: string) =>
                  supabase!.rpc("advance_giveback_payment", {
                    p_payment_id: payment.id,
                    p_event: step,
                    p_note: note,
                    p_evidence_reference: note,
                  }),
              };
            })}
          />
        )}
      />
    </>
  );
}

/**
 * Admin (2A, 1A): who owes what to Every.org for a month. Pawtners
 * pay Every.org themselves; there is no payment integration and ShelterPawtners
 * never holds money.
 */
function SettlementReport() {
  const [month, setMonth] = useState(() => detroitMonth(1));
  const [rows, setRows] = useState<SettlementRow[]>();
  const [payments, setPayments] = useState<PledgePayment[]>([]);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [changes, setChanges] = useState(0);

  useEffect(() => {
    if (!supabase || !/^\d{4}-\d{2}$/.test(month)) return;
    let current = true;
    setProblem("");
    void Promise.all([
      supabase.rpc("giveback_settlement_report", { p_month: `${month}-01` }),
      loadPayments(month),
    ]).then(
      ([{ data, error }, paid]) => {
        if (!current) return;
        if (error) return setProblem("The statement could not be loaded.");
        setRows((data as SettlementRow[]) ?? []);
        setPayments(paid);
      },
      () => {
        if (current) setProblem("The statement could not be loaded.");
      },
    );
    return () => {
      current = false;
    };
  }, [month, changes]);

  return (
    <section
      className="panel giveBackReport"
      aria-labelledby="give-back-report"
    >
      <h2 id="give-back-report">Give-back settlement</h2>
      <p>
        Every statement is due on the 10th of the next month. A credit carries
        forward. Pawtners pay Every.org by bank transfer.
      </p>
      <Field label="Statement month">
        <input
          type="month"
          value={month}
          onChange={(event) => {
            setMonth(event.target.value);
            setRows(undefined);
            setMessage("");
          }}
        />
      </Field>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading the statement…</p>}
      {rows && (
        <>
          <SettlementTable rows={rows} />
          <p role="status">{message}</p>
          <SettlementPayments
            payments={payments}
            rows={rows}
            onDone={(text) => {
              setMessage(text);
              setChanges((count) => count + 1);
            }}
          />
          {rows.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                downloadCsv(
                  `give-back-statement-${month}.csv`,
                  settlementCsv(rows),
                )
              }
            >
              Download CSV
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** The administrator's month-end reports. Redemption counts work with the
 * give-back flag off; the settlement needs it on. Platform fees do not depend
 * on it either. */
export function GiveBackSettlementReport() {
  return (
    <>
      <MonthlyRedemptionReport allShops />
      <CompanyFeeReport />
      {givingCommitmentsEnabled && <SettlementReport />}
    </>
  );
}
