import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { words } from "../requests/OrganizationsAndOffersAdmin";
import { requestDate } from "../requests/OrganizationAccessRequests";
import {
  calendarDate,
  contactText,
  stageText,
  today,
  type ContactKind,
  type PartnerEvent,
  type PartnerNote,
  type Stage,
} from "./partner-tracking";

const batch = 50;

/** A partner's own list from one of the paged platform_partner_* reads. */
function usePaged<T>(name: string, organizationId: string) {
  const [rows, setRows] = useState<T[]>();
  const [total, setTotal] = useState(0);
  const [problem, setProblem] = useState(false);
  const read = useCallback(
    async (offset: number) => {
      const { data, error } = await supabase!.rpc(name, {
        p_organization_id: organizationId,
        p_limit: batch,
        p_offset: offset,
      });
      if (error) return setProblem(true);
      const page = (data ?? []) as (T & { total_count: number })[];
      setProblem(false);
      setTotal(page[0]?.total_count ?? offset);
      setRows((current) =>
        offset ? [...(current ?? []), ...page] : [...page],
      );
    },
    [name, organizationId],
  );
  useEffect(() => {
    void read(0);
  }, [read]);
  return {
    rows,
    problem,
    reload: () => read(0),
    more:
      rows && rows.length < total ? () => void read(rows.length) : undefined,
  };
}

/** Log a call, email, visit or note, and read what was logged before. */
export function PartnerNotes({
  organizationId,
  onAdded,
}: {
  organizationId: string;
  onAdded: () => void;
}) {
  const { rows, problem, reload, more } = usePaged<PartnerNote>(
    "platform_partner_notes",
    organizationId,
  );
  const [kind, setKind] = useState<ContactKind>("call");
  const [day, setDay] = useState(today);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  async function add() {
    if (!body.trim()) return setError("Write what happened.");
    setBusy(true);
    setError("");
    setStatus("");
    const result = await supabase!.rpc("platform_add_partner_note", {
      p_organization_id: organizationId,
      p_kind: kind,
      p_body: body.trim(),
      p_occurred_on: day || null,
    });
    setBusy(false);
    if (result.error)
      return setError(result.error.message || "That could not be saved.");
    setBody("");
    setStatus("Added.");
    void reload();
    onAdded();
  }

  return (
    <div className="requestGroup">
      <form
        className="reasonedForm"
        aria-label="Log a contact"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <div className="crmContactFields">
          <Field label="Type">
            <select
              value={kind}
              onChange={(e) => setKind(e.currentTarget.value as ContactKind)}
            >
              {Object.entries(contactText).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date">
            <input
              type="date"
              max={today()}
              value={day}
              onChange={(e) => setDay(e.currentTarget.value)}
            />
          </Field>
        </div>
        <Field
          label="What happened"
          help="Private. A note cannot be changed later; add a new one to correct it."
          error={error}
        >
          <textarea
            rows={3}
            maxLength={2000}
            value={body}
            onChange={(e) => {
              setBody(e.currentTarget.value);
              setError("");
            }}
          />
        </Field>
        <div className="reasonedActions">
          <Button type="submit" size="sm" variant="save" disabled={busy}>
            {busy ? "Saving…" : "Log it"}
          </Button>
        </div>
      </form>
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">Notes could not be loaded.</p>}
      {!rows && !problem && <p>Loading notes…</p>}
      {rows?.length === 0 && <p>Nothing logged yet.</p>}
      <ul className="requestPeople" aria-label="Contacts and notes">
        {rows?.map((row) => (
          <li key={row.note_id}>
            <p>
              <b>{contactText[row.kind] ?? words(row.kind)}</b>
              {` · ${calendarDate(row.occurred_on)}`}
              {row.author_name && ` · ${row.author_name}`}
            </p>
            <p className="requestText">{row.body}</p>
          </li>
        ))}
      </ul>
      {more && (
        <Button type="button" size="sm" variant="secondary" onClick={more}>
          Show more
        </Button>
      )}
    </div>
  );
}

const eventText: Record<string, string> = {
  "partner_tracking.update": "Stage or follow-up changed",
  "partner_note.add": "Note added",
  "organization.accept_terms": "Terms accepted",
  "organization.address_save": "Address saved",
  "organization.shelter_review": "Shelter reviewed",
  "organization_membership.deactivate": "Access removed",
  "partner_profile.save": "Profile saved",
};

function detail(event: PartnerEvent) {
  const d = event.details;
  const label = (value: unknown) =>
    typeof value === "string"
      ? (stageText[value as Stage] ?? words(value))
      : String(value);
  const parts: string[] = [];
  if (d.from !== undefined && d.to !== undefined && d.from !== d.to)
    parts.push(`${label(d.from)} to ${label(d.to)}`);
  if (d.follow_up_to !== d.follow_up_from && d.follow_up_to)
    parts.push(`Follow up ${calendarDate(String(d.follow_up_to))}`);
  if (d.kind) parts.push(label(d.kind));
  if (d.reason) parts.push(`Reason: ${d.reason}`);
  return parts.join(" · ");
}

export function PartnerHistory({ organizationId }: { organizationId: string }) {
  const { rows, problem, more } = usePaged<PartnerEvent>(
    "platform_partner_history",
    organizationId,
  );
  return (
    <div className="requestGroup">
      {problem && <p role="alert">The history could not be loaded.</p>}
      {!rows && !problem && <p>Loading history…</p>}
      {rows?.length === 0 && <p>Nothing has been recorded yet.</p>}
      <ul className="requestPeople" aria-label="History">
        {rows?.map((row) => (
          <li key={row.event_id}>
            <p>
              <b>
                {eventText[row.action] ?? words(row.action.replace(".", " "))}
              </b>
              {` · ${requestDate(row.created_at)}`}
              {row.actor_name && ` · ${row.actor_name}`}
            </p>
            {detail(row) && <p className="requestText">{detail(row)}</p>}
          </li>
        ))}
      </ul>
      {more && (
        <Button type="button" size="sm" variant="secondary" onClick={more}>
          Show more
        </Button>
      )}
    </div>
  );
}
