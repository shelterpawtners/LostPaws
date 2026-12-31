import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Field, Notice } from "../../../design/ui";
import { supabase } from "../../../lib/supabase";
import { requestDate } from "../../requests/OrganizationAccessRequests";
import {
  Facts,
  RecordList,
  type Column,
  type SavedView,
} from "../../workspace";
import "../admin-crm.css";
import { loadAll } from "../load-all";
import { calendarDate, contactText, today } from "../partner-tracking";
import {
  openStages,
  parseDays,
  stageText,
  type Lead,
  type LeadNote,
  type LeadStage,
  type ReminderSettings,
} from "./guardian-leads";

const isOpen = (lead: Lead) =>
  openStages.includes(lead.stage) ||
  (lead.stage === "expired" && !lead.contact_removed);
const isDue = (lead: Lead) =>
  isOpen(lead) && !!lead.next_follow_up_on && lead.next_follow_up_on <= today();

const badge = (lead: Lead) => (
  <Badge
    tone={
      lead.stage === "joined" ? "success" : isDue(lead) ? "warning" : "neutral"
    }
  >
    {stageText[lead.stage]}
  </Badge>
);

// Names and emails stay out of the grid, so a CSV download holds neither.
const columns: Column<Lead>[] = [
  { id: "pet", label: "Pet", value: (r) => r.pet_name },
  {
    id: "shelter",
    label: "Shelter",
    value: (r) => r.shelter_name,
    filter: true,
  },
  {
    id: "stage",
    label: "Stage",
    value: (r) => stageText[r.stage],
    render: badge,
    filter: true,
  },
  {
    id: "invited",
    label: "Invited",
    value: (r) => r.invited_at?.slice(0, 10) ?? "",
    render: (r) => (r.invited_at ? requestDate(r.invited_at) : "Not sent"),
  },
  {
    id: "followUp",
    label: "Follow-up",
    value: (r) => r.next_follow_up_on ?? "",
    render: (r) => r.next_follow_up_on && calendarDate(r.next_follow_up_on),
  },
];

const views: SavedView<Lead>[] = [
  { id: "all", label: "All", match: () => true },
  { id: "due", label: "Due for follow-up", match: isDue },
  { id: "open", label: "Open", match: isOpen },
  { id: "joined", label: "Joined", match: (r) => r.stage === "joined" },
];

function FollowUpForm({ lead, onSaved }: { lead: Lead; onSaved: () => void }) {
  const [stage, setStage] = useState<LeadStage>(lead.stage);
  const [followUp, setFollowUp] = useState(lead.next_follow_up_on ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("platform_set_guardian_lead", {
      p_activation_id: lead.activation_id,
      p_stage: stage,
      p_next_follow_up_on: stage === "declined" ? null : followUp || null,
    });
    setBusy(false);
    if (error) setProblem(error.message || "That could not be saved.");
    else onSaved();
  }

  return (
    <form
      className="reasonedForm"
      aria-label="Stage and follow-up"
      onSubmit={(event) => void save(event)}
      noValidate
    >
      <Field label="Stage">
        <select
          value={stage}
          onChange={(e) => setStage(e.currentTarget.value as LeadStage)}
        >
          {(lead.stage === "expired"
            ? (["expired", "declined"] as const)
            : (["new", "contacted", "declined"] as const)
          ).map((value) => (
            <option key={value} value={value}>
              {stageText[value]}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Next follow-up"
        help="Leave empty for none."
        error={problem}
      >
        <input
          type="date"
          min={today()}
          disabled={stage === "declined"}
          value={followUp}
          onChange={(e) => setFollowUp(e.currentTarget.value)}
        />
      </Field>
      <div className="reasonedActions">
        <Button type="submit" size="sm" variant="save" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function LeadNotes({ lead }: { lead: Lead }) {
  const [notes, setNotes] = useState<LeadNote[]>();
  const [kind, setKind] = useState<LeadNote["kind"]>("call");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    try {
      setNotes(
        await loadAll<LeadNote>("platform_guardian_lead_notes", {
          p_activation_id: lead.activation_id,
        }),
      );
    } catch {
      setProblem("Notes could not be loaded.");
    }
  }, [lead.activation_id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) return setProblem("Write the note first.");
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("platform_add_guardian_lead_note", {
      p_activation_id: lead.activation_id,
      p_kind: kind,
      p_body: body,
    });
    setBusy(false);
    if (error) return setProblem(error.message || "That could not be saved.");
    setBody("");
    void load();
  }

  return (
    <div className="requestGroup">
      <h3>Notes</h3>
      {lead.contact_removed ? (
        <p>Contact details and notes were removed because the person asked.</p>
      ) : (
        <form
          className="reasonedForm"
          aria-label="Add a note"
          onSubmit={(event) => void add(event)}
          noValidate
        >
          <Field label="Kind">
            <select
              value={kind}
              onChange={(e) =>
                setKind(e.currentTarget.value as LeadNote["kind"])
              }
            >
              {Object.entries(contactText).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note" error={problem}>
            <textarea
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.currentTarget.value)}
            />
          </Field>
          <div className="reasonedActions">
            <Button type="submit" size="sm" variant="save" disabled={busy}>
              {busy ? "Saving…" : "Add note"}
            </Button>
          </div>
        </form>
      )}
      {!notes && !problem && <p>Loading notes…</p>}
      <ul className="requestPeople" aria-label="Notes">
        {notes?.map((note) => (
          <li key={note.note_id}>
            <p>
              <b>
                {contactText[note.kind]}, {calendarDate(note.occurred_on)}
              </b>
              {note.author_name && ` · ${note.author_name}`}
            </p>
            <p>{note.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

const requests = {
  stop: {
    ask: "Stop emails",
    rpc: "platform_stop_adopter_email",
    explain:
      "We won’t email this address about adoptions again, from any shelter.",
    done: "Emails stopped.",
  },
  remove: {
    ask: "Remove contact details",
    rpc: "platform_remove_adopter_details",
    explain:
      "This removes the person’s name, email and our notes from every adoption recorded for this address, ends any open invitation and stops emails. Pet details, microchips and adoption papers stay. It can’t be undone.",
    done: "Contact details removed.",
  },
} as const;

/** What the person asked us for, by email or phone. They may have no account. */
function PersonAsked({
  lead,
  onSaved,
}: {
  lead: Lead;
  onSaved: (text: string) => void;
}) {
  const [asked, setAsked] = useState<keyof typeof requests>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const request = asked && requests[asked];

  async function confirm() {
    if (!request) return;
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc(request.rpc, {
      p_activation_id: lead.activation_id,
    });
    setBusy(false);
    if (error) return setProblem("That could not be saved. Try again.");
    setAsked(undefined);
    onSaved(request.done);
  }

  return (
    <div className="requestGroup">
      <h3>If the person asks</h3>
      {problem && <p role="alert">{problem}</p>}
      {request ? (
        <>
          <p>{request.explain}</p>
          <div className="reasonedActions">
            <Button size="sm" disabled={busy} onClick={() => void confirm()}>
              {busy ? "Saving…" : request.ask}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setAsked(undefined)}
            >
              Go back
            </Button>
          </div>
        </>
      ) : (
        <div className="reasonedActions">
          {lead.stage !== "opted_out" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setAsked("stop")}
            >
              Stop emails
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setAsked("remove")}>
            Remove contact details
          </Button>
        </div>
      )}
    </div>
  );
}

function ReminderTiming() {
  const [saved, setSaved] = useState<ReminderSettings>();
  const [days, setDays] = useState("");
  const [alertDay, setAlertDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");

  const show = (row: ReminderSettings) => {
    setSaved(row);
    setDays(row.reminder_days.join(", "));
    setAlertDay(String(row.shelter_alert_day));
  };
  useEffect(() => {
    void supabase!
      .rpc("platform_guardian_lead_settings")
      .then(({ data, error }) => {
        const row = (data as ReminderSettings[] | null)?.[0];
        if (error || !row) setProblem("Reminder timing could not be loaded.");
        else show(row);
      });
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    const list = parseDays(days);
    const alert = parseDays(alertDay);
    setMessage("");
    if (!list || alert?.length !== 1)
      return setProblem(
        "Enter up to 29 different reminder days and one alert day, from 1 to 365.",
      );
    setBusy(true);
    setProblem("");
    const { data, error } = await supabase!.rpc(
      "platform_set_guardian_lead_settings",
      {
        p_reminder_days: list,
        p_shelter_alert_day: alert[0],
        p_enabled: false,
      },
    );
    setBusy(false);
    const row = (data as ReminderSettings[] | null)?.[0];
    if (error || !row)
      return setProblem(error?.message || "That could not be saved.");
    show(row);
    setMessage("Timing saved. Reminders stay off.");
  }

  return (
    <section aria-labelledby="leadReminders">
      <h2 id="leadReminders">Reminder timing</h2>
      <Notice tone="info" role="note">
        Reminders are off. Nothing is sent to anyone.
      </Notice>
      {problem && <p role="alert">{problem}</p>}
      {message && <p role="status">{message}</p>}
      {saved && (
        <form
          className="reasonedForm"
          aria-label="Reminder timing"
          onSubmit={(event) => void save(event)}
          noValidate
        >
          <Field
            label="Reminder days"
            help="Days after the invitation. No one gets more than 30 emails in 12 months."
          >
            <input
              inputMode="numeric"
              value={days}
              onChange={(e) => setDays(e.currentTarget.value)}
            />
          </Field>
          <Field label="Shelter alert day">
            <input
              inputMode="numeric"
              value={alertDay}
              onChange={(e) => setAlertDay(e.currentTarget.value)}
            />
          </Field>
          <div className="reasonedActions">
            <Button type="submit" size="sm" variant="save" disabled={busy}>
              {busy ? "Saving…" : "Save timing"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Issue 607: adopters a shelter named who may still join. Administrators only. */
export function GuardianLeads() {
  const [rows, setRows] = useState<Lead[]>();
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await loadAll<Lead>("platform_guardian_leads"));
      setProblem("");
    } catch {
      setProblem("Guardian leads could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <h1 className="workspacePageTitle">Guardian leads</h1>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading Guardian leads…</p>}
      {rows && (
        <RecordList
          label="Guardian leads"
          csvName="guardian-leads"
          rows={rows}
          rowId={(r) => r.activation_id}
          columns={columns}
          views={views}
          emptyText="No leads yet."
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id);
            setMessage("");
          }}
          onOpen={setSelectedId}
          panelStatus={message}
          panel={(lead) => (
            <>
              {badge(lead)}
              <Facts
                items={[
                  ["Adopter", lead.adopter_name],
                  ["Email", lead.adopter_email],
                  ["Shelter", lead.shelter_name],
                  ["Pet", lead.pet_name],
                  ["Named", requestDate(lead.named_at)],
                  ["Invited", lead.invited_at && requestDate(lead.invited_at)],
                ]}
              />
              {isOpen(lead) && !lead.contact_removed && (
                <FollowUpForm
                  key={`${lead.activation_id}:${lead.stage}`}
                  lead={lead}
                  onSaved={() => {
                    setMessage("Saved.");
                    void load();
                  }}
                />
              )}
              <LeadNotes key={lead.activation_id} lead={lead} />
              {!lead.contact_removed && (
                <PersonAsked
                  key={`asked:${lead.activation_id}`}
                  lead={lead}
                  onSaved={(text) => {
                    setMessage(text);
                    void load();
                  }}
                />
              )}
            </>
          )}
        />
      )}
      <ReminderTiming />
    </>
  );
}
