// Issue 607: the platform fee each business owes for a month. A record only:
// nothing here sends an invoice or takes a payment.
import { useEffect, useId, useState } from "react";
import type { Database } from "../../../supabase/types/database";
import { Button, Field } from "../../design/ui";
import { downloadCsv, toCsv } from "../../lib/csv";
import { detroitMonth } from "../../lib/detroit-month";
import { formatUsdMinor } from "../../lib/giveback";
import { supabase } from "../../lib/supabase";
import "./Giving.css";

export type CompanyFeeRow =
  Database["public"]["Functions"]["company_fee_report"]["Returns"][number];

function money(minor: number) {
  return minor < 0 ? `−${formatUsdMinor(-minor)}` : formatUsdMinor(minor);
}

/** Dollars for a spreadsheet, e.g. -100 -> "-1.00". */
function dollars(minor: number) {
  const value = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}

export function companyFeeCsv(rows: CompanyFeeRow[], month: string) {
  return toCsv([
    [
      "Business",
      "Month",
      "Redemptions charged",
      "Fees charged (USD)",
      "Reversals credited",
      "Credits (USD)",
      "Fees owed to Shelter Pawtners (USD)",
    ],
    ...rows.map((row) => [
      row.business_name,
      month,
      row.charge_count,
      dollars(Number(row.charged_minor)),
      row.credit_count,
      dollars(Number(row.credited_minor)),
      dollars(Number(row.net_minor)),
    ]),
  ]);
}

export function CompanyFeeTable({ rows }: { rows: CompanyFeeRow[] }) {
  const total = rows.reduce((sum, row) => sum + Number(row.net_minor), 0);
  return (
    <div
      className="giveBackTableWrap"
      // Scrolls sideways on phones, so it must be reachable by keyboard.
      tabIndex={0}
      role="region"
      aria-label="Platform fees table"
    >
      <table className="giveBackTable">
        <caption>Fees owed to Shelter Pawtners, by business</caption>
        <thead>
          <tr>
            <th scope="col">Business</th>
            <th scope="col">Fees owed</th>
            <th scope="col">Redemptions charged</th>
            <th scope="col">Fees charged</th>
            <th scope="col">Reversal credits</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.organization_id}>
              <th scope="row">{row.business_name}</th>
              <td>
                <strong>{money(Number(row.net_minor))}</strong>
              </td>
              <td>{row.charge_count}</td>
              <td>{money(Number(row.charged_minor))}</td>
              <td>{money(Number(row.credited_minor))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">All businesses</th>
            <td>
              <strong>{money(total)}</strong>
            </td>
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function CompanyFeeReport() {
  const [month, setMonth] = useState(() => detroitMonth(1));
  const [rows, setRows] = useState<CompanyFeeRow[]>();
  const [problem, setProblem] = useState("");
  const [denied, setDenied] = useState(false);
  const headingId = useId();

  useEffect(() => {
    if (!supabase || !/^\d{4}-\d{2}$/.test(month)) return;
    let current = true;
    void supabase
      .rpc("company_fee_report", { p_month: `${month}-01` })
      .then(({ data, error }) => {
        if (!current) return;
        setDenied(error?.code === "42501");
        setProblem(error ? "The fee report could not be loaded." : "");
        setRows(error ? undefined : (data ?? []));
      });
    return () => {
      current = false;
    };
  }, [month]);

  if (denied) return null;
  return (
    <section className="panel giveBackReport" aria-labelledby={headingId}>
      <h2 id={headingId}>Platform fees owed</h2>
      <p>
        The fee each business owes Shelter Pawtners for redeemed offers. A
        reversal is credited in the month it happens. Nothing is invoiced or
        collected from here.
      </p>
      <Field label="Fee month">
        <input
          type="month"
          value={month}
          max={detroitMonth()}
          onChange={(event) => {
            setMonth(event.target.value);
            setRows(undefined);
          }}
        />
      </Field>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading the fees…</p>}
      {rows && rows.length === 0 && <p>No fees recorded for this month.</p>}
      {rows && rows.length > 0 && (
        <>
          <CompanyFeeTable rows={rows} />
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              downloadCsv(
                `platform-fees-${month}.csv`,
                companyFeeCsv(rows, month),
              )
            }
          >
            Download fees CSV
          </Button>
        </>
      )}
    </section>
  );
}
