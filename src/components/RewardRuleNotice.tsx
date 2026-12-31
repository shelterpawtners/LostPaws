import { useEffect, useState } from "react";
import { Notice } from "../design/ui";
import {
  readRewardRuleNotices,
  type RewardRuleNotice as Row,
} from "../lib/business-approval";
import "./business-approval.css";

/** Offers from before the double rule, and when each one pauses (D-059 row 22). */
export function RewardRuleNotice({
  organizationId,
  version,
}: {
  organizationId: string;
  /** Changes when the offer list reloads. */
  version?: unknown;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let current = true;
    void readRewardRuleNotices(organizationId).then(
      (found) => current && setRows(found),
      () => current && setRows([]),
    );
    return () => {
      current = false;
    };
  }, [organizationId, version]);

  if (!rows.length) return null;
  const paused = rows.some((row) => row.is_paused);
  const until = new Date(rows[0].pauses_at).toLocaleDateString("en-US", {
    dateStyle: "long",
  });
  return (
    <div className="offerHolds">
      <Notice
        tone="warning"
        title={
          paused
            ? "Paused until you raise the shelter pet reward"
            : `Raise the shelter pet reward by ${until}`
        }
      >
        <p>
          The shelter pet reward must be at least double the standard one. For
          example, 10% for everyone and 20% for shelter pet Guardians.{" "}
          {paused
            ? "Guardians can’t find or claim these offers. Codes they already have still work."
            : "After that date these offers pause until you change them."}
        </p>
        <ul>
          {rows.map((row) => (
            <li key={row.offer_id}>{row.title}</li>
          ))}
        </ul>
      </Notice>
    </div>
  );
}
