import { useCallback, useEffect, useState } from "react";
import type { Database } from "../../../supabase/types/database";
import { Button, Field } from "../../design/ui";
import { calendarDay, detroitMonth } from "../../lib/detroit-month";
import { formatUsdMinor, givingCommitmentsEnabled } from "../../lib/giveback";
import { supabase } from "../../lib/supabase";
import { GiveBackTotals } from "./GiveBackTotals";
import { PaymentList } from "./PaymentList";
import {
  loadPayments,
  parseCents,
  paymentProblems,
  type PaymentForm,
  type PledgePayment,
} from "./pledge-payments";
import "./Giving.css";

type StatementRow =
  Database["public"]["Functions"]["partner_giveback_statement"]["Returns"][number];

const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Detroit" });
const recipient = (row: StatementRow) =>
  [row.recipient_name, row.recipient_designation].filter(Boolean).join(" ");

/** What a business says it paid. No money moves here. */
function RecordPayment({
  row,
  onDone,
  onCancel,
}: {
  row: StatementRow;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<PaymentForm>({
    amount: (Number(row.outstanding_minor) / 100).toFixed(2),
    paidOn: "",
    proof: "",
  });
  const [problems, setProblems] = useState<ReturnType<typeof paymentProblems>>(
    {},
  );
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const bind = (field: keyof PaymentForm) => ({
    value: form[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = event.currentTarget;
      setForm((old) => ({ ...old, [field]: value }));
      setProblems((old) => ({ ...old, [field]: undefined }));
      setFailed("");
    },
  });

  async function save() {
    if (busy) return;
    const found = paymentProblems(form, Number(row.outstanding_minor), today());
    setProblems(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setFailed("");
    const { error } = await supabase!.rpc("record_giveback_payment", {
      p_organization_id: row.partner_organization_id,
      p_payment: {
        donation_recipient_id: row.donation_recipient_id,
        statement_month: row.statement_month,
        amount_minor: String(parseCents(form.amount)),
        paid_on: form.paidOn,
        evidence_reference: form.proof.trim(),
      },
    });
    setBusy(false);
    if (error)
      return setFailed(
        error.hint === "waiting_for_shelter"
          ? "This shelter can’t receive gifts yet, so nothing is due. The pledge stays recorded."
          : "That could not be saved. Check the details and try again.",
      );
    onDone();
  }

  return (
    <form
      className="pledgePaymentForm"
      aria-label={`Record a payment for ${recipient(row)}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p>Record it after you have paid. This page does not move any money.</p>
      <Field label="Amount paid (USD)" error={problems.amount}>
        <input inputMode="decimal" maxLength={12} {...bind("amount")} />
      </Field>
      <Field label="Paid on" error={problems.paidOn}>
        <input type="date" max={today()} {...bind("paidOn")} />
      </Field>
      <Field label="Receipt or transfer number" error={problems.proof}>
        <input maxLength={500} {...bind("proof")} />
      </Field>
      {failed && <p role="alert">{failed}</p>}
      <div className="pledgePaymentActions">
        <Button type="submit" size="sm" variant="save" disabled={busy}>
          {busy ? "Saving…" : "Save payment"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          Go back
        </Button>
      </div>
    </form>
  );
}

function statusLine(row: StatementRow, current: boolean) {
  if (current) return "This month is still open. The amount can change.";
  if (Number(row.outstanding_minor) > 0)
    return row.due_on
      ? `Due ${calendarDay(row.due_on)}, by bank transfer to Every.org.`
      : "Owed from an earlier month, by bank transfer to Every.org.";
  if (row.settlement_status === "waiting_for_shelter")
    return "Nothing to pay yet. This shelter can’t receive gifts yet, so the pledge waits.";
  if (row.settlement_status === "credit_carried_forward")
    return "You have a credit. It lowers the next statement.";
  return "Nothing is owed.";
}
const signed = (minor: number) =>
  `${minor < 0 ? "−" : ""}${formatUsdMinor(Math.abs(minor))}`;

function Statement({
  organizationId,
  canPay,
}: {
  organizationId: string;
  canPay: boolean;
}) {
  const [month, setMonth] = useState(() => detroitMonth(1));
  const [rows, setRows] = useState<StatementRow[]>();
  const [payments, setPayments] = useState<PledgePayment[]>([]);
  const [problem, setProblem] = useState("");
  const [paying, setPaying] = useState("");
  const [message, setMessage] = useState("");
  const [saves, setSaves] = useState(0);

  const load = useCallback(async () => {
    const [statement, paid] = await Promise.all([
      supabase!.rpc("partner_giveback_statement", {
        p_organization_id: organizationId,
        p_month: `${month}-01`,
      }),
      loadPayments(month, organizationId),
    ]);
    if (statement.error) throw statement.error;
    return { rows: statement.data ?? [], paid };
  }, [organizationId, month]);

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    let current = true;
    load().then(
      (found) => {
        if (!current) return;
        setRows(found.rows);
        setPayments(found.paid);
        setProblem("");
      },
      () => {
        if (current) setProblem("The pledge statement could not be loaded.");
      },
    );
    return () => {
      current = false;
    };
  }, [load, month, saves]);

  const open = month === detroitMonth();
  return (
    <section
      className="giveBackReport pledgeStatement"
      aria-labelledby="pledge-statement"
    >
      <h2 id="pledge-statement">Shelter pledge statement</h2>
      <GiveBackTotals key={saves} organizationId={organizationId} />
      <Field label="Statement month">
        <input
          type="month"
          value={month}
          max={detroitMonth()}
          onChange={(event) => {
            setMonth(event.target.value);
            setRows(undefined);
            setPaying("");
            setMessage("");
          }}
        />
      </Field>
      <p role="status" aria-live="polite">
        {message || (!rows && !problem ? "Loading the statement…" : "")}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {rows?.length === 0 && <p>No pledges for this month.</p>}
      {rows?.map((row) => (
        <article
          key={row.donation_recipient_id}
          className="pledgeStatementRow"
          aria-label={recipient(row)}
        >
          <h3>{recipient(row)}</h3>
          <dl>
            <div>
              <dt>Pledged this month</dt>
              <dd>{signed(Number(row.accrued_minor))}</dd>
            </div>
            {Number(row.carried_in_minor) !== 0 && (
              <div>
                <dt>Carried from earlier months</dt>
                <dd>{signed(Number(row.carried_in_minor))}</dd>
              </div>
            )}
            <div>
              <dt>Still owed, with earlier months</dt>
              <dd>{signed(Math.max(0, Number(row.outstanding_minor)))}</dd>
            </div>
          </dl>
          <p>{statusLine(row, open)}</p>
          {canPay &&
            !open &&
            Number(row.outstanding_minor) > 0 &&
            (paying === row.donation_recipient_id ? (
              <RecordPayment
                row={row}
                onCancel={() => setPaying("")}
                onDone={() => {
                  setPaying("");
                  setMessage("The payment is recorded.");
                  setSaves((count) => count + 1);
                }}
              />
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={`Record a payment for ${recipient(row)}`}
                onClick={() => {
                  setPaying(row.donation_recipient_id);
                  setMessage("");
                }}
              >
                Record a payment
              </Button>
            ))}
        </article>
      ))}
      {rows && payments.length > 0 && (
        <>
          <h3>Payments for this month</h3>
          <PaymentList
            payments={payments}
            nameOf={(payment) => {
              const row = rows.find(
                (r) =>
                  r.donation_recipient_id === payment.donation_recipient_id,
              );
              return row ? `for ${recipient(row)}` : "";
            }}
          />
        </>
      )}
    </section>
  );
}

/** A business sees what it pledged, what it owes and what arrived. */
export function PledgeStatement(props: {
  organizationId: string;
  canPay: boolean;
}) {
  return givingCommitmentsEnabled && supabase ? <Statement {...props} /> : null;
}
