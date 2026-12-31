import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { requestDate } from "../requests/OrganizationAccessRequests";
import "../requests/requests.css";
import {
  ReasonedActions,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../workspace";
import "./admin-crm.css";
import { loadAll } from "./load-all";
import {
  offerBadge,
  offerChoices,
  OfferDetails,
  offerFacts,
  offerStateText,
  type AdminOffer,
  type OfferState,
} from "./offers";
import { TransactionList } from "./transactions";

const columns: Column<AdminOffer>[] = [
  { id: "title", label: "Offer", value: (r) => r.title },
  {
    id: "business",
    label: "Business",
    value: (r) => r.business_name,
    filter: true,
  },
  {
    id: "state",
    label: "State",
    value: (r) => offerStateText[r.state],
    render: offerBadge,
  },
  {
    id: "ends",
    label: "Ends",
    value: (r) => r.ends_at?.slice(0, 10) ?? "",
    render: (r) => (r.ends_at ? requestDate(r.ends_at) : "No end date"),
  },
  { id: "claimed", label: "Claimed", value: (r) => r.claimed_count },
  { id: "redeemed", label: "Redeemed", value: (r) => r.redeemed_count },
  {
    id: "added",
    label: "Added",
    value: (r) => r.created_at.slice(0, 10),
    render: (r) => requestDate(r.created_at),
    optional: true,
  },
];

const view = (state: OfferState): SavedView<AdminOffer> => ({
  id: state,
  label: offerStateText[state],
  match: (row) => row.state === state,
});
const views: SavedView<AdminOffer>[] = [
  { id: "all", label: "All", match: () => true },
  // A live offer can also have a change waiting.
  {
    id: "review",
    label: "Needs review",
    match: (row) => !!row.review_hold_id,
  },
  view("live"),
  view("scheduled"),
  view("paused"),
  view("on_hold"),
  view("ended"),
];

/** Issue 607: every partner offer, with its terms beside the decision. */
export function OffersWorkspace() {
  const [rows, setRows] = useState<AdminOffer[]>();
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();

  const load = useCallback(async () => {
    try {
      setRows(await loadAll<AdminOffer>("platform_offers"));
      setProblem("");
    } catch {
      setProblem("Offers could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const actions = (offer: AdminOffer) => (
    <ReasonedActions
      key={`${offer.offer_id}:${offer.state}:${offer.review_hold_id}`}
      subject={offer.title}
      choices={offerChoices(offer)}
      reasonHelp="Kept in the record. The business sees it when you hold or send back."
      onDone={(done) => {
        setMessage(done);
        void load();
      }}
    />
  );
  const record = rows?.find((r) => r.offer_id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.offer_id}
            title={record.title}
            badge={offerBadge(record)}
            backLabel="Back to offers"
            onBack={() => setRecordId(null)}
            status={message}
            actions={actions(record)}
            details={
              <>
                <p>
                  <Link to={`?page=partners&record=${record.organization_id}`}>
                    Open {record.business_name}
                  </Link>
                </p>
                {offerFacts(record)}
              </>
            }
            tabs={[
              {
                id: "offer",
                label: "Offer",
                panel: <OfferDetails offer={record} />,
              },
              {
                id: "transactions",
                label: "Transactions",
                panel: (
                  <TransactionList
                    key={record.offer_id}
                    p_offer_id={record.offer_id}
                  />
                ),
              },
            ]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Offers</h1>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading offers…</p>}
      {rows && (
        <RecordList
          label="Offers"
          csvName="offers"
          rows={rows}
          rowId={(r) => r.offer_id}
          columns={columns}
          views={views}
          initialSort={{ column: "ends", direction: "ascending" }}
          emptyText="No offers yet."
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
          panel={(offer) => (
            <>
              {offerBadge(offer)}
              {actions(offer)}
              <OfferDetails offer={offer} />
              {offerFacts(offer)}
            </>
          )}
        />
      )}
    </RecordWorkspace>
  );
}
