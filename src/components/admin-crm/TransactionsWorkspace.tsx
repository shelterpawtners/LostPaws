import { useState } from "react";
import { requestDate } from "../requests/OrganizationAccessRequests";
import {
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../workspace";
import "./admin-crm.css";
import {
  memberName,
  ReverseAction,
  transactionBadge,
  transactionFacts,
  transactionStateText,
  useTransactions,
  type Transaction,
  type TransactionState,
} from "./transactions";

const columns: Column<Transaction>[] = [
  { id: "offer", label: "Offer", value: (r) => r.offer_title },
  {
    id: "business",
    label: "Business",
    value: (r) => r.business_name,
    filter: true,
  },
  { id: "member", label: "Member or shelter", value: memberName },
  { id: "pet", label: "Pet", value: (r) => r.pet_name ?? "" },
  {
    id: "state",
    label: "State",
    value: (r) => transactionStateText[r.state],
    render: transactionBadge,
  },
  {
    id: "claimed",
    label: "Claimed",
    value: (r) => r.claimed_at,
    render: (r) => requestDate(r.claimed_at),
  },
  {
    id: "redeemed",
    label: "Redeemed",
    value: (r) => r.redeemed_at ?? "",
    render: (r) => r.redeemed_at && requestDate(r.redeemed_at),
  },
];

const view = (state: TransactionState): SavedView<Transaction> => ({
  id: state,
  label: transactionStateText[state],
  match: (row) => row.state === state,
});
const views: SavedView<Transaction>[] = [
  { id: "all", label: "All", match: () => true },
  view("claimed"),
  view("redeemed"),
  view("reversed"),
  view("expired"),
];

/** Issue 607: every claim and what became of it. */
export function TransactionsWorkspace() {
  const { rows, problem, load } = useTransactions();
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();
  const done = (text: string) => {
    setMessage(text);
    void load();
  };
  const record = rows?.find((r) => r.claim_id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.claim_id}
            title={record.offer_title}
            badge={transactionBadge(record)}
            backLabel="Back to transactions"
            onBack={() => setRecordId(null)}
            status={message}
            actions={<ReverseAction row={record} onDone={done} />}
            details={null}
            tabs={[
              {
                id: "claim",
                label: "Claim",
                panel: transactionFacts(record),
              },
            ]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Transactions</h1>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading transactions…</p>}
      {rows && (
        <RecordList
          label="Transactions"
          csvName="transactions"
          rows={rows}
          rowId={(r) => r.claim_id}
          columns={columns}
          views={views}
          initialSort={{ column: "claimed", direction: "descending" }}
          emptyText="No claims yet."
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id);
            setMessage("");
          }}
          onOpen={(id) => {
            setMessage("");
            setRecordId(id);
          }}
          panelStatus={message}
          panel={(row) => (
            <>
              {transactionBadge(row)}
              <ReverseAction row={row} onDone={done} />
              {transactionFacts(row)}
            </>
          )}
        />
      )}
    </RecordWorkspace>
  );
}
