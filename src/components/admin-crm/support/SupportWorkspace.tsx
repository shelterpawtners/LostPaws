import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "../../../design/ui";
import { requestDate } from "../../requests/OrganizationAccessRequests";
import "../../requests/requests.css";
import {
  Facts,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../../workspace";
import "../admin-crm.css";
import { loadAll } from "../load-all";
import { CasePanel, CasePet } from "./CaseRecord";
import {
  label,
  outcomeText,
  personas,
  statusText,
  typeText,
  urgencyText,
  type SupportCase,
} from "./cases";
import { statusBadge } from "./MemberCases";

const from = (row: SupportCase) =>
  row.member_name ?? row.member_email ?? "Unnamed member";
const urgencyBadge = (row: SupportCase) => (
  <Badge tone={urgencyText[row.severity]?.[0]}>
    {label(urgencyText, row.severity)}
  </Badge>
);
const outcomeBadge = (row: SupportCase) =>
  row.outcome && (
    <Badge tone={outcomeText[row.outcome]?.[0]}>
      {label(outcomeText, row.outcome)}
    </Badge>
  );
const urgent = (row: SupportCase) =>
  row.is_open && (row.severity === "p0" || row.severity === "p1");

const columns: Column<SupportCase>[] = [
  { id: "subject", label: "Case", value: (r) => r.subject },
  { id: "from", label: "From", value: from },
  {
    id: "persona",
    label: "Who they are",
    value: (r) => personas(r).join(", "),
    filterValues: personas,
    filter: true,
  },
  {
    id: "type",
    label: "Type",
    value: (r) => label(typeText, r.category),
    filter: true,
  },
  {
    id: "urgency",
    label: "Urgency",
    value: (r) => label(urgencyText, r.severity),
    render: urgencyBadge,
    filter: true,
  },
  {
    id: "status",
    label: "Status",
    value: (r) => label(statusText, r.status),
    render: (r) => statusBadge(r.status),
    filter: true,
  },
  {
    id: "outcome",
    label: "Outcome",
    value: (r) => (r.outcome ? label(outcomeText, r.outcome) : ""),
    render: outcomeBadge,
    filter: true,
  },
  {
    id: "sent",
    label: "Opened",
    value: (r) => r.created_at,
    render: (r) => requestDate(r.created_at),
  },
  {
    id: "reference",
    label: "Reference",
    value: (r) => r.reference_code,
    optional: true,
  },
  {
    id: "email",
    label: "Email",
    value: (r) => r.member_email ?? "",
    optional: true,
  },
  {
    id: "organizations",
    label: "Organizations",
    value: (r) => r.organization_names.join(", "),
    optional: true,
  },
  { id: "pet", label: "Pet", value: (r) => r.pet_name ?? "", optional: true },
  {
    id: "handled",
    label: "Handled",
    value: (r) => r.handled_at ?? "",
    render: (r) => r.handled_at && requestDate(r.handled_at),
    optional: true,
  },
];

const views: SavedView<SupportCase>[] = [
  { id: "open", label: "Open", match: (r) => r.is_open },
  { id: "new", label: "New", match: (r) => r.status === "new" },
  { id: "urgent", label: "Urgent or high", match: urgent },
  {
    id: "waiting",
    label: "Waiting on them",
    match: (r) => r.status === "waiting_on_user",
  },
  { id: "handled", label: "Handled", match: (r) => !r.is_open },
  { id: "all", label: "All", match: () => true },
];

const badges = (row: SupportCase) => (
  <>
    {statusBadge(row.status)} {urgencyBadge(row)} {outcomeBadge(row)}
  </>
);
const facts = (row: SupportCase) => (
  <Facts
    items={[
      ["Reference", row.reference_code],
      [
        "From",
        <Link to={`?page=savers&record=${row.member_id}`}>{from(row)}</Link>,
      ],
      [
        "Email",
        row.member_email && (
          <a
            href={`mailto:${row.member_email}?subject=${encodeURIComponent(`${row.reference_code}: ${row.subject}`)}`}
          >
            {row.member_email}
          </a>
        ),
      ],
      ["Who they are", personas(row).join(", ")],
      ["Organizations", row.organization_names.join(", ")],
      ["Type", label(typeText, row.category)],
      [
        "Pet",
        row.pet_id && (
          <Link to={`?page=pets&record=${row.pet_id}`}>
            {row.pet_name || "Unnamed pet"}
          </Link>
        ),
      ],
      ["Offer", row.offer_title],
      ["Business", row.business_name],
      ["Opened", requestDate(row.created_at)],
      ["Opened by", row.opened_by_admin ? "An administrator" : null],
      ["Handled", row.handled_at && requestDate(row.handled_at)],
    ]}
  />
);

/** Issue 607: support cases from every member, open and handled. */
export function SupportWorkspace() {
  const [rows, setRows] = useState<SupportCase[]>();
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();
  const load = useCallback(async () => {
    try {
      setRows(await loadAll<SupportCase>("platform_support_cases"));
      setProblem("");
    } catch {
      setProblem("Support cases could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const done = (text: string) => {
    setMessage(text);
    void load();
  };
  const record = rows?.find((r) => r.ticket_id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.ticket_id}
            title={record.subject}
            badge={badges(record)}
            backLabel="Back to support"
            onBack={() => setRecordId(null)}
            status={message}
            details={facts(record)}
            tabs={[
              {
                id: "case",
                label: "Case",
                panel: <CasePanel row={record} onDone={done} />,
              },
              {
                id: "pet",
                label: "Pet",
                panel: <CasePet row={record} onDone={done} />,
              },
            ]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Support</h1>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading support cases…</p>}
      {rows && (
        <RecordList
          label="Support cases"
          csvName="support-cases"
          rows={rows}
          rowId={(r) => r.ticket_id}
          columns={columns}
          views={views}
          initialSort={{ column: "sent", direction: "descending" }}
          emptyText="No support cases yet."
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id);
            setMessage("");
          }}
          onOpen={(id) => {
            setMessage("");
            setRecordId(id);
          }}
          panel={(row) => (
            <>
              <p>{badges(row)}</p>
              <p className="requestText">{row.description}</p>
              {facts(row)}
            </>
          )}
        />
      )}
    </RecordWorkspace>
  );
}
