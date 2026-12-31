import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "../../../design/ui";
import { requestDate } from "../../requests/OrganizationAccessRequests";
import { loadAll } from "../load-all";
import {
  label,
  outcomeText,
  statusText,
  typeText,
  type SupportCase,
} from "./cases";
import { OpenCase } from "./OpenCase";

export const statusBadge = (status: string) => (
  <Badge tone={statusText[status]?.[0]}>{label(statusText, status)}</Badge>
);

/** One member's cases, with a way to open another for them. */
export function MemberCases({
  memberId,
  memberName,
}: {
  memberId: string;
  memberName: string;
}) {
  const [rows, setRows] = useState<SupportCase[]>();
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const load = useCallback(
    () =>
      loadAll<SupportCase>("platform_support_cases", {
        p_member_id: memberId,
      }).then(setRows, () => setProblem("Support cases could not be loaded.")),
    [memberId],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className="requestGroup">
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      <OpenCase
        memberId={memberId}
        memberName={memberName}
        onOpened={(message) => {
          setStatus(message);
          void load();
        }}
      />
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading support cases…</p>}
      {rows?.length === 0 && <p>No support cases.</p>}
      <ul className="requestPeople" aria-label="Support cases">
        {rows?.map((row) => (
          <li key={row.ticket_id}>
            <p>
              <Link to={`?page=support&record=${row.ticket_id}`}>
                {row.subject}
              </Link>{" "}
              {statusBadge(row.status)}
            </p>
            <p>
              {[
                row.reference_code,
                label(typeText, row.category),
                requestDate(row.created_at),
                row.outcome && label(outcomeText, row.outcome),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
