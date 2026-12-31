import { useCallback, useEffect, useState } from "react";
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

const batch = 100;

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

const type = (row: PlatformOrganization) =>
  kindText[row.organization_kind] ?? words(row.organization_kind);
const day = (value: string | null) => value?.slice(0, 10) ?? "";
const badge = (row: PlatformOrganization) => (
  <Badge tone={statusTone[filterOf(row.status)]}>
    {filterText[filterOf(row.status)]}
  </Badge>
);

const columns: Column<PlatformOrganization>[] = [
  { id: "name", label: "Name", value: (r) => r.public_name },
  { id: "type", label: "Type", value: type, filter: true },
  {
    id: "status",
    label: "Status",
    value: (r) => filterText[filterOf(r.status)],
    render: badge,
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
    match: (row: PlatformOrganization) => filterOf(row.status) === id,
  }) satisfies SavedView<PlatformOrganization>;
const views: SavedView<PlatformOrganization>[] = [
  { id: "all", label: "All", match: () => true },
  status("waiting"),
  status("active"),
  status("suspended"),
  status("rejected"),
];

function facts(row: PlatformOrganization) {
  return (
    <Facts
      items={[
        ["Type", type(row)],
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
  const [rows, setRows] = useState<PlatformOrganization[]>();
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();

  const load = useCallback(async () => {
    try {
      setRows(await loadPartners());
      setProblem("");
    } catch {
      setProblem("Partners could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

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
            title={record.public_name}
            badge={badge(record)}
            backLabel="Back to partners"
            onBack={() => setRecordId(null)}
            status={message}
            actions={actions(record)}
            details={facts(record)}
            tabs={[
              {
                id: "people",
                label: "People",
                panel: <Staff organization={record} />,
              },
            ]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Partners</h1>
      {problem && <p role="alert">{problem}</p>}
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
