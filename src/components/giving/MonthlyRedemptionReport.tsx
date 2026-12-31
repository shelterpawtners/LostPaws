// Issue 607: the month's redemption counts, for a shop (its own) and for the
// administrator (every shop). Independent of the give-back flag.
import { useEffect, useId, useRef, useState } from "react";
import type { Database } from "../../../supabase/types/database";
import { Button, Field } from "../../design/ui";
import { downloadCsv, toCsv } from "../../lib/csv";
import { calendarDay, detroitMonth } from "../../lib/detroit-month";
import { supabase } from "../../lib/supabase";
import { ReverseRedemptionForm } from "../ReverseRedemptionForm";
import "./Giving.css";

type Functions = Database["public"]["Functions"];
export type MonthlyRedemptionRow =
  Functions["monthly_redemption_report"]["Returns"][number];
type MonthRedemption = Functions["admin_month_redemptions"]["Returns"][number];

export function monthlyRedemptionCsv(rows: MonthlyRedemptionRow[]) {
  return toCsv([
    [
      "Business",
      "Month",
      "Used",
      "Reversed",
      "Corrections to earlier months",
      "Net",
      "Month closes after",
      "Status",
    ],
    ...rows.map((row) => [
      row.business_name,
      row.month.slice(0, 7),
      row.confirmed_count,
      row.reversed_count,
      row.correction_count,
      row.net_count,
      row.closes_on,
      row.is_closed ? "Final" : "Can still change",
    ]),
  ]);
}

export function MonthlyRedemptionTable({
  rows,
  onReview,
}: {
  rows: MonthlyRedemptionRow[];
  onReview?: (row: MonthlyRedemptionRow) => void;
}) {
  return (
    <div
      className="giveBackTableWrap"
      // Scrolls sideways on phones, so it must be reachable by keyboard.
      tabIndex={0}
      role="region"
      aria-label="Monthly redemptions table"
    >
      <table className="giveBackTable">
        <caption>Redemptions by business</caption>
        <thead>
          <tr>
            <th scope="col">Business</th>
            <th scope="col">Used</th>
            <th scope="col">Reversed</th>
            <th scope="col">Corrected</th>
            <th scope="col">Net</th>
            {onReview && <th scope="col">Correct</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.organization_id}>
              <th scope="row">{row.business_name}</th>
              <td>{row.confirmed_count}</td>
              <td>{row.reversed_count}</td>
              <td>{row.correction_count}</td>
              <td>
                <strong>{row.net_count}</strong>
              </td>
              {onReview && (
                <td>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Review ${row.business_name} redemptions`}
                    onClick={() => onReview(row)}
                  >
                    Review
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MonthRedemptions({
  row,
  onReversed,
}: {
  row: MonthlyRedemptionRow;
  onReversed: () => void;
}) {
  const [items, setItems] = useState<MonthRedemption[]>();
  const [problem, setProblem] = useState("");
  const [reversing, setReversing] = useState("");
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (!supabase) return;
    let current = true;
    void supabase
      .rpc("admin_month_redemptions", {
        p_organization_id: row.organization_id,
        p_month: row.month,
      })
      .then(({ data, error }) => {
        if (!current) return;
        setProblem(error ? "The redemptions could not be loaded." : "");
        if (!error) setItems(data ?? []);
      });
    return () => {
      current = false;
    };
  }, [row.organization_id, row.month, attempt]);

  const close = () => {
    setReversing("");
    heading.current?.focus();
  };
  return (
    <div className="redemptionRecent">
      <h3 ref={heading} tabIndex={-1}>
        {row.business_name}: redemptions used this month
      </h3>
      {problem && <p role="alert">{problem}</p>}
      {!items && !problem && <p role="status">Loading redemptions…</p>}
      {items?.length === 0 && <p>None were used this month.</p>}
      <ul>
        {items?.map((item) => {
          const used = new Date(item.confirmed_at).toLocaleString("en-US", {
            timeZone: "America/Detroit",
            dateStyle: "medium",
            timeStyle: "short",
          });
          return (
            <li key={item.redemption_id}>
              <p>
                {item.offer_title} · {used}
                {item.status === "reversed" &&
                  ` · Reversed${item.reversal_reason ? `: ${item.reversal_reason}` : ""}`}
              </p>
              {item.status === "confirmed" &&
                (reversing === item.redemption_id ? (
                  <ReverseRedemptionForm
                    redemption={item}
                    onCancel={close}
                    onDone={() => {
                      close();
                      setAttempt((count) => count + 1);
                      onReversed();
                    }}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Reverse ${item.offer_title}, ${used}`}
                    onClick={() => setReversing(item.redemption_id)}
                  >
                    Reverse
                  </Button>
                ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function MonthlyRedemptionReport({
  allShops = false,
  refreshKey = 0,
}: {
  allShops?: boolean;
  refreshKey?: number;
}) {
  const [month, setMonth] = useState(() => detroitMonth(allShops ? 1 : 0));
  const [rows, setRows] = useState<MonthlyRedemptionRow[]>();
  const [problem, setProblem] = useState("");
  const [denied, setDenied] = useState(false);
  const [reviewing, setReviewing] = useState<MonthlyRedemptionRow>();
  const [changes, setChanges] = useState(0);
  const headingId = useId();

  useEffect(() => {
    if (!supabase || !/^\d{4}-\d{2}$/.test(month)) return;
    let current = true;
    void supabase
      .rpc("monthly_redemption_report", {
        p_month: `${month}-01`,
        p_all_shops: allShops,
      })
      .then(({ data, error }) => {
        if (!current) return;
        setDenied(error?.code === "42501");
        setProblem(error ? "The monthly report could not be loaded." : "");
        setRows(error ? undefined : (data ?? []));
      });
    return () => {
      current = false;
    };
  }, [month, allShops, refreshKey, changes]);

  // Only an administrator gets every shop; anyone else sees nothing here.
  if (denied) return null;
  const first = rows?.[0];
  // The shop's report sits under "Recent redemptions".
  const Heading = allShops ? "h2" : "h3";
  return (
    <section
      className={allShops ? "panel giveBackReport" : "giveBackReport"}
      aria-labelledby={headingId}
    >
      <Heading id={headingId}>Monthly redemptions</Heading>
      <p>
        Net is what counts for the month: used, less reversed, less corrections
        to earlier months. Months follow Detroit time.
      </p>
      <Field label="Month">
        <input
          type="month"
          value={month}
          max={detroitMonth()}
          onChange={(event) => {
            setMonth(event.target.value);
            setRows(undefined);
            setReviewing(undefined);
          }}
        />
      </Field>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading the month…</p>}
      {rows && !first && <p>No redemptions for this month.</p>}
      {rows && first && (
        <>
          <p>
            {first.is_closed
              ? `Final. This month closed on ${calendarDay(first.closes_on)}.`
              : `Not final yet. This month closes on ${calendarDay(first.closes_on)}.`}{" "}
            Later reversals count as corrections.
          </p>
          <MonthlyRedemptionTable
            rows={rows}
            onReview={allShops ? setReviewing : undefined}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              downloadCsv(
                `redemptions-${month}.csv`,
                monthlyRedemptionCsv(rows),
              )
            }
          >
            Download CSV
          </Button>
        </>
      )}
      {reviewing && (
        <MonthRedemptions
          key={reviewing.organization_id + reviewing.month}
          row={reviewing}
          onReversed={() => setChanges((count) => count + 1)}
        />
      )}
    </section>
  );
}
