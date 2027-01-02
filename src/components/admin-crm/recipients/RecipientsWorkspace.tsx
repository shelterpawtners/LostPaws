import { useCallback, useEffect, useState } from "react";
import type { Database } from "../../../../supabase/types/database";
import { Badge, Button, Field } from "../../../design/ui";
import type { PlatformOrganization } from "../../../lib/business-approval";
import { calendarDay } from "../../../lib/detroit-month";
import { formatUsdMinor } from "../../../lib/giveback";
import { supabase } from "../../../lib/supabase";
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
import {
  detroitDay,
  formFor,
  formProblems,
  missingFacts,
  recipientTerms,
  saveProblem,
  statusEffect,
  statusText,
  type Problems,
  type Recipient,
  type RecipientForm,
} from "./recipients";

type Shelter = Pick<PlatformOrganization, "organization_id" | "public_name">;

type ListRow =
  Database["public"]["Functions"]["admin_giveback_recipients"]["Returns"][number];

async function loadRecipients() {
  const [list, records, organizations] = await Promise.all([
    supabase!.rpc("admin_giveback_recipients"),
    supabase!
      .from("donation_recipients")
      .select(
        "id,organization_id,public_name,designation,ein,provider_recipient_id,authorization_reference,authorized_at,ag_registration_checked_on,ag_registration_reference,eligibility_status",
      )
      .eq("is_demo", false),
    loadAll<PlatformOrganization>("platform_organizations"),
  ]);
  if (list.error) throw list.error;
  if (records.error) throw records.error;
  const state = new Map(
    ((list.data ?? []) as ListRow[]).map((r) => [r.recipient_id, r]),
  );
  return {
    recipients: (records.data ?? []).map((row): Recipient => ({
      ...row,
      can_receive: state.get(row.id)?.can_receive ?? false,
      name_shared: state.get(row.id)?.name_shared ?? false,
      pledged_minor: Number(state.get(row.id)?.pledged_minor ?? 0),
    })),
    shelters: organizations
      .filter((o) => ["shelter", "rescue"].includes(o.organization_kind))
      .sort((a, b) => a.public_name.localeCompare(b.public_name)),
  };
}

const name = (row: Recipient) => row.public_name || "Unnamed recipient";
const badge = (row: Recipient) =>
  row.can_receive ? (
    <Badge tone="success">Can receive</Badge>
  ) : row.eligibility_status === "pending" ? (
    <Badge tone="warning">Not ready</Badge>
  ) : (
    <Badge tone="danger">
      {statusText[row.eligibility_status] ?? row.eligibility_status}
    </Badge>
  );
const pledged = (row: Recipient) =>
  `${row.pledged_minor < 0 ? "−" : ""}${formatUsdMinor(Math.abs(row.pledged_minor))}`;

const views: SavedView<Recipient>[] = [
  { id: "all", label: "All", match: () => true },
  { id: "ready", label: "Can receive", match: (r) => r.can_receive },
  { id: "waiting", label: "Can’t receive yet", match: (r) => !r.can_receive },
];

/** Records who receives pledges, and the proof that they agreed. */
function RecipientEditor({
  row,
  shelters,
  onSaved,
  onCancel,
}: {
  row?: Recipient;
  shelters: Shelter[];
  onSaved: (id: string) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(() => formFor(row));
  const [problems, setProblems] = useState<Problems>({});
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const today = detroitDay(new Date());

  const bind = (field: keyof RecipientForm) => ({
    value: form[field],
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
    ) => {
      const { value } = event.currentTarget;
      setForm((old) => ({ ...old, [field]: value }));
      setProblems((old) => ({ ...old, [field]: undefined }));
      setFailed("");
    },
  });

  async function save() {
    if (busy) return;
    const found = formProblems(form, today);
    setProblems(found);
    if (Object.keys(found).length)
      return setFailed("Fix the marked fields, then save again.");
    setBusy(true);
    setFailed("");
    const { data, error } = await supabase!.rpc("record_giveback_recipient", {
      // The database takes null for a new record; the generated type does not say so.
      p_recipient_id: (row?.id ?? null) as string,
      p_terms: recipientTerms(form),
    });
    setBusy(false);
    if (error) return setFailed(saveProblem(error));
    onSaved(data);
  }

  return (
    <form
      className="reasonedForm"
      aria-label={row ? `Edit ${name(row)}` : "Add a pledge recipient"}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Field
        label="Public name"
        help="The charity that receives the money, as it agreed to be named."
        error={problems.name}
      >
        <input maxLength={160} {...bind("name")} />
      </Field>
      <Field
        label="What the gift is for"
        help="Follows the name, such as “for the city animal shelter”. Leave empty if the name says it."
        error={problems.designation}
      >
        <input maxLength={200} {...bind("designation")} />
      </Field>
      <Field
        label="Shelter it receives for"
        help="Pledges for this shelter’s ShelterCARDs go to this recipient. A shelter can have only one."
      >
        <select {...bind("organizationId")}>
          <option value="">No shelter account</option>
          {shelters.map((s) => (
            <option key={s.organization_id} value={s.organization_id}>
              {s.public_name}
            </option>
          ))}
        </select>
      </Field>
      <div className="crmContactFields">
        <Field label="EIN" help="Like 12-3456789." error={problems.ein}>
          <input maxLength={10} {...bind("ein")} />
        </Field>
        <Field label="Every.org name or ID" help="Leave empty for none.">
          <input maxLength={200} {...bind("everyOrgId")} />
        </Field>
      </div>
      <Field
        label="Where the signed permission is kept"
        help="A file name or link. Only administrators see it."
        error={problems.permission}
      >
        <input maxLength={500} {...bind("permission")} />
      </Field>
      <Field label="Permission signed on" error={problems.permissionOn}>
        <input type="date" max={today} {...bind("permissionOn")} />
      </Field>
      <Field
        label="Michigan charity registration checked on"
        error={problems.registrationOn}
      >
        <input type="date" max={today} {...bind("registrationOn")} />
      </Field>
      <Field
        label="What the check found"
        help="The registration number, or why none is needed."
      >
        <input maxLength={500} {...bind("registration")} />
      </Field>
      <Field
        label="Status"
        help={statusEffect[form.status]}
        error={problems.status}
      >
        <select {...bind("status")}>
          {Object.entries(statusText).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {failed && <p role="alert">{failed}</p>}
      <div className="reasonedActions">
        <Button type="submit" size="sm" variant="save" disabled={busy}>
          {busy ? "Saving…" : "Save recipient"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          Go back
        </Button>
      </div>
    </form>
  );
}

/** Issue 607: the charities that may receive shelter pledges. */
export function RecipientsWorkspace() {
  const [loaded, setLoaded] =
    useState<Awaited<ReturnType<typeof loadRecipients>>>();
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();
  const load = useCallback(async () => {
    try {
      setLoaded(await loadRecipients());
      setProblem("");
    } catch {
      setProblem("Pledge recipients could not be loaded.");
    }
  }, []);
  useEffect(() => void load(), [load]);

  const shelters = loaded?.shelters ?? [];
  const shelterName = (row: Recipient) =>
    shelters.find((s) => s.organization_id === row.organization_id)
      ?.public_name ?? "";
  const columns: Column<Recipient>[] = [
    { id: "name", label: "Recipient", value: name },
    { id: "shelter", label: "Shelter", value: shelterName },
    {
      id: "state",
      label: "State",
      value: (r) =>
        r.can_receive
          ? "Can receive"
          : (statusText[r.eligibility_status] ?? ""),
      render: badge,
    },
    {
      id: "pledged",
      label: "Pledged so far",
      value: (r) => r.pledged_minor,
      render: pledged,
    },
  ];

  const facts = (row: Recipient) => {
    const missing = missingFacts(formFor(row));
    return (
      <>
        {row.name_shared && (
          <p>
            More than one shelter uses this name. Its pledges wait until you
            save which shelter it is.
          </p>
        )}
        {!row.can_receive && missing.length > 0 && (
          <p>Still needed: {missing.join(", ")}.</p>
        )}
        <Facts
          items={[
            ["What the gift is for", row.designation],
            ["Shelter", shelterName(row)],
            ["Pledged so far", pledged(row)],
            ["EIN", row.ein],
            ["Every.org name or ID", row.provider_recipient_id],
            ["Signed permission", row.authorization_reference],
            [
              "Signed on",
              row.authorized_at && calendarDay(detroitDay(row.authorized_at)),
            ],
            [
              "Registration checked",
              row.ag_registration_checked_on &&
                calendarDay(row.ag_registration_checked_on),
            ],
            ["What the check found", row.ag_registration_reference],
            ["Status", statusText[row.eligibility_status]],
          ]}
        />
      </>
    );
  };

  const saved = (id: string) => {
    setMessage("The recipient is saved.");
    setAdding(false);
    void load().then(() => setRecordId(id));
  };
  const record = loaded?.recipients.find((r) => r.id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.id}
            title={name(record)}
            badge={badge(record)}
            backLabel="Back to pledge recipients"
            onBack={() => setRecordId(null)}
            status={message}
            details={null}
            tabs={[
              { id: "recipient", label: "Recipient", panel: facts(record) },
              {
                id: "edit",
                label: "Edit",
                panel: (
                  <RecipientEditor
                    key={JSON.stringify(record)}
                    row={record}
                    shelters={shelters}
                    onSaved={() => {
                      setMessage("The recipient is saved.");
                      void load();
                    }}
                    onCancel={() => setRecordId(null)}
                  />
                ),
              },
            ]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Pledge recipients</h1>
      <p>
        A charity is named to businesses and Guardians only after it agreed in
        writing and you approve it here. No money moves from this page.
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!loaded && !problem && <p role="status">Loading pledge recipients…</p>}
      {loaded &&
        (adding ? (
          <RecipientEditor
            shelters={shelters}
            onSaved={saved}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <>
            <div className="reasonedActions crmAdd">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setMessage("");
                  setAdding(true);
                }}
              >
                Add a recipient
              </Button>
            </div>
            <RecordList
              label="Pledge recipients"
              csvName="pledge-recipients"
              rows={loaded.recipients}
              rowId={(r) => r.id}
              columns={columns}
              views={views}
              initialSort={{ column: "name", direction: "ascending" }}
              emptyText="No recipient recorded yet."
              selectedId={selectedId}
              onSelect={setSelectedId}
              onOpen={(id) => {
                setMessage("");
                setRecordId(id);
              }}
              panel={(row) => (
                <>
                  {badge(row)}
                  {facts(row)}
                </>
              )}
            />
          </>
        ))}
    </RecordWorkspace>
  );
}
