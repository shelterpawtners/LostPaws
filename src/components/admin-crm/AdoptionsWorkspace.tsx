import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, type BadgeTone } from "../../design/ui";
import type { PlatformOrganization } from "../../lib/business-approval";
import { supabase } from "../../lib/supabase";
import { requestDate } from "../requests/OrganizationAccessRequests";
import "../requests/requests.css";
import {
  Facts,
  ReasonedActions,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Choice,
  type Column,
  type SavedView,
} from "../workspace";
import "./admin-crm.css";
import { loadAll } from "./load-all";

const stateText = {
  staged: "Not sent",
  invited: "Waiting for Guardian",
  accepted: "Adopted",
  conflict: "Needs review",
  declined: "Declined",
  expired: "Expired",
  withdrawn: "Withdrawn",
  purged: "Details removed",
} as const;
type State = keyof typeof stateText;

const tones: Record<State, BadgeTone> = {
  staged: "neutral",
  invited: "info",
  accepted: "success",
  conflict: "warning",
  declined: "danger",
  expired: "neutral",
  withdrawn: "neutral",
  purged: "neutral",
};

const conflictText: Record<string, string> = {
  recorder_is_invitee:
    "The person accepting also recorded this adoption for the shelter.",
  shelter_member: "The person accepting works for the shelter.",
  email_mismatch:
    "Accepted from a different email address than the one invited.",
  other_guardian: "The pet already has another Guardian.",
  existing_external_id:
    "A pet with this shelter's identifier is already recorded.",
};
/** The reasons an administrator can decide; the others have no decision. */
const reviewable = ["recorder_is_invitee", "shelter_member", "email_mismatch"];

const deliveryText: Record<string, string> = {
  pending: "Sending",
  sending: "Sending",
  sent: "Sent",
  failed: "Email failed",
};

/** One row of list_adoption_activations, with the shelter's name added. */
type Adoption = {
  activation_id: string;
  shelter_organization_id: string;
  shelter_name: string;
  status: State;
  conflict_reason: string | null;
  adopter_name: string | null;
  adopter_email: string | null;
  pet_name: string | null;
  species: string | null;
  breed: string | null;
  microchip_number: string | null;
  adoption_date: string | null;
  invitation_delivery: string | null;
  reminder_delivery: string | null;
  invited_at: string | null;
  expires_at: string | null;
  accepted_at: string | null;
  created_at: string;
};

async function loadAdoptions() {
  const [list, organizations] = await Promise.all([
    supabase!.rpc("list_adoption_activations", {
      p_shelter_organization_id: null,
    }),
    loadAll<PlatformOrganization>("platform_organizations"),
  ]);
  if (list.error) throw list.error;
  const names = new Map(
    organizations.map((o) => [o.organization_id, o.public_name]),
  );
  return ((list.data ?? []) as Omit<Adoption, "shelter_name">[]).map(
    (row): Adoption => ({
      ...row,
      shelter_name: names.get(row.shelter_organization_id) ?? "Unknown shelter",
    }),
  );
}

const petName = (row: Adoption) => row.pet_name || "Unnamed pet";
const delivery = (value: string | null) =>
  value ? (deliveryText[value] ?? value) : null;
// Date-only values are calendar dates, so they are not shifted to local time.
const calendar = (value: string | null) =>
  value &&
  new Date(`${value}T12:00:00`).toLocaleDateString("en-US", {
    dateStyle: "medium",
  });
const badge = (row: Adoption) => (
  <Badge tone={tones[row.status]}>{stateText[row.status]}</Badge>
);
const waitingForDecision = (row: Adoption) =>
  row.status === "conflict" && reviewable.includes(row.conflict_reason ?? "");

const columns: Column<Adoption>[] = [
  { id: "pet", label: "Pet", value: petName },
  {
    id: "shelter",
    label: "Shelter",
    value: (r) => r.shelter_name,
    filter: true,
  },
  { id: "guardian", label: "Guardian", value: (r) => r.adopter_name ?? "" },
  {
    id: "state",
    label: "State",
    value: (r) => stateText[r.status],
    render: badge,
  },
  {
    id: "email",
    label: "Invitation email",
    value: (r) => delivery(r.invitation_delivery) ?? "",
  },
  {
    id: "adopted",
    label: "Adoption date",
    value: (r) => r.adoption_date ?? "",
    render: (r) => calendar(r.adoption_date),
  },
  {
    id: "added",
    label: "Added",
    value: (r) => r.created_at.slice(0, 10),
    render: (r) => requestDate(r.created_at),
    optional: true,
  },
];

const view = (state: State): SavedView<Adoption> => ({
  id: state,
  label: stateText[state],
  match: (row) => row.status === state,
});
const views: SavedView<Adoption>[] = [
  { id: "all", label: "All", match: () => true },
  view("conflict"),
  view("invited"),
  {
    id: "failed",
    label: "Email failed",
    match: (row) => row.invitation_delivery === "failed",
  },
  view("accepted"),
  view("expired"),
];

function decisions(row: Adoption): Choice[] {
  const review = (decision: "approve" | "decline") => (note: string) =>
    supabase!.rpc("platform_review_adoption_activation", {
      p_activation_id: row.activation_id,
      p_decision: decision,
      p_note: note,
    });
  return [
    {
      id: "approve",
      label: "Approve",
      title: `Approve the adoption of ${petName(row)}`,
      effect:
        "The invitation opens again, and the same person can accept it. Approve only with the adoption paperwork and confirmation from the shelter or rescue.",
      variant: "save",
      run: review("approve"),
      done: "Approved. The invitation is open again.",
    },
    {
      id: "decline",
      label: "Decline",
      title: `Decline the adoption of ${petName(row)}`,
      effect: "The adoption is withdrawn and the invitation stops working.",
      variant: "cancel",
      run: review("decline"),
      done: "Declined. The adoption is withdrawn.",
    },
  ];
}

const facts = (row: Adoption) => (
  <Facts
    items={[
      [
        "Shelter",
        <Link to={`?page=partners&record=${row.shelter_organization_id}`}>
          {row.shelter_name}
        </Link>,
      ],
      ["Guardian", row.adopter_name],
      ["Email", row.adopter_email],
      ["Species", row.species],
      ["Breed", row.breed],
      ["Microchip", row.microchip_number],
      ["Adoption date", calendar(row.adoption_date)],
      ["Invitation email", delivery(row.invitation_delivery)],
      ["Reminder email", delivery(row.reminder_delivery)],
      ["Invited", row.invited_at && requestDate(row.invited_at)],
      ["Invitation ends", row.expires_at && requestDate(row.expires_at)],
      ["Accepted", row.accepted_at && requestDate(row.accepted_at)],
    ]}
  />
);

/** Issue 607: every shelter adoption, and the ones waiting for a decision. */
export function AdoptionsWorkspace() {
  const [rows, setRows] = useState<Adoption[]>();
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();

  const load = useCallback(async () => {
    try {
      setRows(await loadAdoptions());
      setProblem("");
    } catch {
      setProblem("Adoptions could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const review = (row: Adoption) =>
    row.status === "conflict" && (
      <>
        <p>
          {conflictText[row.conflict_reason ?? ""] ??
            "This adoption could not be completed."}
        </p>
        {waitingForDecision(row) && (
          <ReasonedActions
            key={row.activation_id}
            subject={petName(row)}
            choices={decisions(row)}
            reasonLabel="Note"
            reasonMissing="Add a short note."
            onDone={(done) => {
              setMessage(done);
              void load();
            }}
          />
        )}
      </>
    );
  const record = rows?.find((r) => r.activation_id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.activation_id}
            title={petName(record)}
            badge={badge(record)}
            backLabel="Back to adoptions"
            onBack={() => setRecordId(null)}
            status={message}
            actions={review(record)}
            details={null}
            tabs={[{ id: "adoption", label: "Adoption", panel: facts(record) }]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Adoptions</h1>
      <p className="crmNote">
        Proof of adoption is the adoption paperwork and confirmation from the
        shelter or rescue. Paperwork and shelter confirmations that Guardians
        send in are reviewed in <Link to="?">Work queues</Link>.
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading adoptions…</p>}
      {rows && (
        <RecordList
          label="Adoptions"
          csvName="adoptions"
          rows={rows}
          rowId={(r) => r.activation_id}
          columns={columns}
          views={views}
          initialSort={{ column: "adopted", direction: "descending" }}
          emptyText="No shelter adoptions yet."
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
              {badge(row)}
              {review(row)}
              {facts(row)}
            </>
          )}
        />
      )}
    </RecordWorkspace>
  );
}
