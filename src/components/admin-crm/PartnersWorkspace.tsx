import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "../../design/ui";
import type { PlatformOrganization } from "../../lib/business-approval";
import { supabase } from "../../lib/supabase";
import { requestDate } from "../requests/OrganizationAccessRequests";
import {
  filterOf,
  filterText,
  kindText,
  organizationChoices,
  Staff,
  statusTone,
  words,
} from "../requests/OrganizationsAndOffersAdmin";
import {
  Facts,
  ReasonedActions,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../workspace";
import { PartnerHistory, PartnerNotes } from "./PartnerActivity";
import "./admin-crm.css";
import { PartnerOffers } from "./PartnerOffers";
import { TransactionList } from "./transactions";
import { TrackingForm } from "./PartnerTracking";
import {
  calendarDate,
  contactText,
  loadTracking,
  stageText,
  today,
  type Tracking,
} from "./partner-tracking";

const batch = 100;

type Row = PlatformOrganization & { tracking?: Tracking };

/** Every partner, newest first: the function returns at most 100 at a time. */
async function loadPartners() {
  const all: PlatformOrganization[] = [];
  for (;;) {
    const { data, error } = await supabase!.rpc("platform_organizations", {
      p_limit: batch,
      p_offset: all.length,
    });
    if (error) throw error;
    const rows = (data ?? []) as PlatformOrganization[];
    all.push(...rows);
    if (rows.length < batch || all.length >= rows[0].total_count) return all;
  }
}

const stage = (row: Row) => (row.tracking ? stageText[row.tracking.stage] : "");
const followUp = (row: Row) => row.tracking?.next_follow_up_on ?? "";
const followUpDue = (row: Row) => !!followUp(row) && followUp(row) <= today();
const lastContact = (row: Row) =>
  row.tracking?.last_contact_on && row.tracking.last_contact_kind
    ? `${contactText[row.tracking.last_contact_kind]}, ${calendarDate(row.tracking.last_contact_on)}`
    : "";

const type = (row: PlatformOrganization) =>
  kindText[row.organization_kind] ?? words(row.organization_kind);
const day = (value: string | null) => value?.slice(0, 10) ?? "";
const badge = (row: PlatformOrganization) => (
  <Badge tone={statusTone[filterOf(row.status)]}>
    {filterText[filterOf(row.status)]}
  </Badge>
);

const columns: Column<Row>[] = [
  { id: "name", label: "Name", value: (r) => r.public_name },
  { id: "type", label: "Type", value: type, filter: true },
  {
    id: "status",
    label: "Status",
    value: (r) => filterText[filterOf(r.status)],
    render: badge,
  },
  { id: "stage", label: "Stage", value: stage, filter: true },
  {
    id: "followUp",
    label: "Follow-up",
    value: followUp,
    render: (r) =>
      followUp(r) &&
      `${calendarDate(followUp(r))}${followUpDue(r) ? " (due)" : ""}`,
  },
  {
    id: "lastContact",
    label: "Last contact",
    value: (r) => r.tracking?.last_contact_on ?? "",
    render: lastContact,
    optional: true,
  },
  {
    id: "offers",
    label: "Live offers",
    value: (r) => (r.is_business ? r.live_offers : ""),
  },
  {
    id: "joined",
    label: "Added",
    value: (r) => day(r.created_at),
    render: (r) => requestDate(r.created_at),
  },
  {
    id: "owner",
    label: "Owner",
    value: (r) => r.owner_name ?? "",
    optional: true,
  },
  {
    id: "email",
    label: "Owner email",
    value: (r) => r.owner_email ?? "",
    optional: true,
  },
  {
    id: "terms",
    label: "Terms",
    value: (r) =>
      !r.is_business ? "" : r.terms_accepted_at ? "Accepted" : "Not accepted",
    optional: true,
  },
];

const status = (id: ReturnType<typeof filterOf>) =>
  ({
    id,
    label: filterText[id],
    match: (row: Row) => filterOf(row.status) === id,
  }) satisfies SavedView<Row>;
const views: SavedView<Row>[] = [
  { id: "all", label: "All", match: () => true },
  status("waiting"),
  { id: "due", label: "Follow-up due", match: followUpDue },
  status("active"),
  status("suspended"),
  status("rejected"),
];

function facts(row: Row) {
  return (
    <Facts
      items={[
        ["Type", type(row)],
        ["Stage", stage(row)],
        ["Next follow-up", followUp(row) && calendarDate(followUp(row))],
        ["Last contact", lastContact(row)],
        ["Owner", row.owner_name],
        [
          "Owner email",
          row.owner_email && (
            <a href={`mailto:${row.owner_email}`}>{row.owner_email}</a>
          ),
        ],
        [
          "Phone",
          row.public_phone && (
            <a href={`tel:${row.public_phone}`}>{row.public_phone}</a>
          ),
        ],
        ["Public email", row.public_email],
        ["Website", row.website_url],
        ["Added", requestDate(row.created_at)],
        [
          "Terms",
          row.is_business &&
            (row.terms_accepted_at
              ? `Accepted ${requestDate(row.terms_accepted_at)} (${row.terms_version})`
              : "Not accepted"),
        ],
        ["Live offers", row.is_business && String(row.live_offers)],
      ]}
    />
  );
}

/** Issue 607: the founder's partner list, built on the workspace kit. */
export function PartnersWorkspace() {
  const [partners, setPartners] = useState<PlatformOrganization[]>();
  const [tracking, setTracking] = useState<Map<string, Tracking>>();
  const [trackingProblem, setTrackingProblem] = useState("");
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();

  const load = useCallback(async () => {
    try {
      setPartners(await loadPartners());
      setProblem("");
    } catch {
      setProblem("Partners could not be loaded.");
    }
  }, []);
  const loadStages = useCallback(async () => {
    try {
      setTracking(await loadTracking());
      setTrackingProblem("");
    } catch {
      setTrackingProblem("Stages and follow-ups could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
    void loadStages();
  }, [load, loadStages]);
  const rows = useMemo<Row[] | undefined>(
    () =>
      partners?.map((row) => ({
        ...row,
        tracking: tracking?.get(row.organization_id),
      })),
    [partners, tracking],
  );

  const select = (id: string | null) => {
    setSelectedId(id);
    setMessage("");
  };
  const actions = (row: PlatformOrganization) => (
    <ReasonedActions
      key={`${row.organization_id}:${row.status}`}
      subject={row.public_name}
      choices={organizationChoices(row)}
      onDone={(done) => {
        setMessage(done);
        void load();
      }}
    />
  );
  const record = rows?.find((r) => r.organization_id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.organization_id}
            title={record.public_name}
            badge={badge(record)}
            backLabel="Back to partners"
            onBack={() => setRecordId(null)}
            status={message}
            actions={actions(record)}
            details={facts(record)}
            editor={(close) => (
              <TrackingForm
                organizationId={record.organization_id}
                tracking={record.tracking}
                onCancel={close}
                onSaved={() => {
                  close();
                  setMessage("Stage and follow-up saved.");
                  void loadStages();
                }}
              />
            )}
            tabs={[
              {
                id: "activity",
                label: "Activity",
                panel: (
                  <PartnerNotes
                    key={record.organization_id}
                    organizationId={record.organization_id}
                    onAdded={() => void loadStages()}
                  />
                ),
              },
              ...(record.is_business
                ? [
                    {
                      id: "offers",
                      label: "Offers",
                      panel: (
                        <PartnerOffers
                          key={record.organization_id}
                          organizationId={record.organization_id}
                        />
                      ),
                    },
                    {
                      id: "transactions",
                      label: "Transactions",
                      panel: (
                        <TransactionList
                          key={record.organization_id}
                          p_organization_id={record.organization_id}
                        />
                      ),
                    },
                  ]
                : []),
              {
                id: "people",
                label: "People",
                panel: <Staff organization={record} />,
              },
              {
                id: "history",
                label: "History",
                panel: (
                  <PartnerHistory
                    key={record.organization_id}
                    organizationId={record.organization_id}
                  />
                ),
              },
            ]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Partners</h1>
      {problem && <p role="alert">{problem}</p>}
      {trackingProblem && <p role="alert">{trackingProblem}</p>}
      {!rows && !problem && <p role="status">Loading partners…</p>}
      {rows && (
        <RecordList
          label="Partners"
          csvName="partners"
          rows={rows}
          rowId={(r) => r.organization_id}
          columns={columns}
          views={views}
          initialSort={{ column: "joined", direction: "descending" }}
          emptyText="No partners yet."
          selectedId={selectedId}
          onSelect={select}
          onOpen={(id) => {
            setMessage("");
            setRecordId(id);
          }}
          panelStatus={message}
          panel={(row) => (
            <>
              {badge(row)}
              {actions(row)}
              {facts(row)}
            </>
          )}
        />
      )}
    </RecordWorkspace>
  );
}
