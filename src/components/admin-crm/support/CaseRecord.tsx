import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Field } from "../../../design/ui";
import { supabase } from "../../../lib/supabase";
import { requestDate } from "../../requests/OrganizationAccessRequests";
import {
  entryText,
  isDone,
  label,
  outcomeText,
  statusText,
  typeText,
  urgencyText,
  type CaseEntry,
  type SupportCase,
} from "./cases";

/** Type, urgency, status, outcome and an internal note, saved together. */
function UpdateCase({
  row,
  onDone,
}: {
  row: SupportCase;
  onDone: (message: string) => void;
}) {
  const [category, setCategory] = useState(row.category);
  const [severity, setSeverity] = useState(row.severity);
  const [status, setStatus] = useState(row.status);
  const [outcome, setOutcome] = useState(row.outcome ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const done = isDone(status);

  async function save() {
    if (busy) return;
    if (done && !outcome) return setProblem("Choose how the case ended.");
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("platform_update_support_case", {
      p_ticket_id: row.ticket_id,
      p_category: category,
      p_severity: severity,
      p_status: status,
      p_outcome: done ? outcome : null,
      p_note: note.trim() || null,
    });
    setBusy(false);
    if (error) return setProblem(error.message || "That could not be saved.");
    setNote("");
    onDone("The case is saved.");
  }

  const choice = (
    name: string,
    value: string,
    set: (next: string) => void,
    options: [string, string][],
    error?: string,
  ) => (
    <Field label={name} error={error}>
      <select value={value} onChange={(e) => set(e.currentTarget.value)}>
        {options.map(([code, text]) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
  const names = (map: Record<string, [unknown, string]>) =>
    Object.entries(map).map(([k, [, text]]) => [k, text] as [string, string]);

  return (
    <form
      className="reasonedForm"
      aria-label="Work this case"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="crmContactFields">
        {choice("Type", category, setCategory, Object.entries(typeText))}
        {choice("Urgency", severity, setSeverity, names(urgencyText))}
        {choice("Status", status, setStatus, names(statusText))}
        {done &&
          choice(
            "How it ended",
            outcome,
            (next) => {
              setOutcome(next);
              setProblem("");
            },
            [["", "Choose one"], ...names(outcomeText)],
            outcome ? undefined : problem,
          )}
      </div>
      <Field
        label="Internal note"
        help="Only administrators see it. Reply to the member by email."
      >
        <textarea
          rows={2}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.currentTarget.value)}
        />
      </Field>
      {problem && !(done && !outcome) && <p role="alert">{problem}</p>}
      <div className="reasonedActions">
        <Button type="submit" size="sm" variant="save" disabled={busy}>
          {busy ? "Saving…" : "Save case"}
        </Button>
      </div>
    </form>
  );
}

/** What was asked, the form to work it, and everything since. */
export function CasePanel({
  row,
  onDone,
}: {
  row: SupportCase;
  onDone: (message: string) => void;
}) {
  const [entries, setEntries] = useState<CaseEntry[]>();
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase!.rpc(
      "platform_support_case_history",
      { p_ticket_id: row.ticket_id },
    );
    setProblem(error ? "The history could not be loaded." : "");
    if (!error) setEntries((data ?? []) as CaseEntry[]);
  }, [row.ticket_id]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className="requestGroup">
      <h2 className="crmListTitle">What they wrote</h2>
      <p className="requestText">{row.description}</p>
      <h2 className="crmListTitle">Work this case</h2>
      <UpdateCase
        row={row}
        onDone={(message) => {
          onDone(message);
          void load();
        }}
      />
      <h2 className="crmListTitle">History</h2>
      {problem && <p role="alert">{problem}</p>}
      {!entries && !problem && <p>Loading history…</p>}
      {entries?.length === 0 && <p>Nothing has happened yet.</p>}
      <ul className="requestPeople" aria-label="Case history">
        {entries?.map((entry) => (
          <li key={entry.entry_id}>
            {entry.kind === "message" ? (
              <>
                <p>
                  <b>{entry.author_name ?? "Unnamed member"}</b>{" "}
                  <Badge tone={entry.from_member ? "info" : "neutral"}>
                    {entry.from_member
                      ? "From the member"
                      : entry.is_internal
                        ? "Internal note"
                        : "Reply"}
                  </Badge>
                </p>
                <p className="requestText">{entry.body}</p>
              </>
            ) : (
              <p>{entryText(entry)}</p>
            )}
            <p>
              {[
                entry.kind !== "message" && entry.author_name,
                requestDate(entry.created_at),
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

type PetChoice = { pet_id: string; pet_name: string | null };

/** Says which pet a case is about: one of the member's, or by card number. */
export function CasePet({
  row,
  onDone,
}: {
  row: SupportCase;
  onDone: (message: string) => void;
}) {
  const [pets, setPets] = useState<PetChoice[]>([]);
  const [petId, setPetId] = useState(row.pet_id ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    void supabase!
      .rpc("platform_member_pets", { p_member_id: row.member_id })
      .then(({ data }) => setPets((data ?? []) as PetChoice[]));
  }, [row.member_id]);
  const listed =
    row.pet_id && !pets.some((p) => p.pet_id === row.pet_id)
      ? [{ pet_id: row.pet_id, pet_name: row.pet_name }, ...pets]
      : pets;

  async function save() {
    if (busy) return;
    setBusy(true);
    setProblem("");
    let id: string | null = petId || null;
    const wanted = code.trim().toUpperCase();
    if (wanted) {
      const { data, error } = await supabase!.rpc("platform_pets", {
        p_query: wanted,
      });
      const found = (
        (data ?? []) as { pet_id: string; certificate_code: string | null }[]
      ).find((pet) => pet.certificate_code?.toUpperCase() === wanted);
      if (error || !found) {
        setBusy(false);
        return setProblem("No pet has that card number.");
      }
      id = found.pet_id;
    }
    const { error } = await supabase!.rpc("platform_link_support_pet", {
      p_ticket_id: row.ticket_id,
      p_pet_id: id,
    });
    setBusy(false);
    if (error) return setProblem(error.message || "That could not be saved.");
    setPetId(id ?? "");
    setCode("");
    onDone(id ? "The case is linked to the pet." : "No pet is linked now.");
  }

  return (
    <form
      className="reasonedForm"
      aria-label="Pet this case is about"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Field label="Pet">
        <select value={petId} onChange={(e) => setPetId(e.currentTarget.value)}>
          <option value="">No pet</option>
          {listed.map((pet) => (
            <option key={pet.pet_id} value={pet.pet_id}>
              {pet.pet_name || "Unnamed pet"}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Or a ShelterCARD number" error={problem}>
        <input value={code} onChange={(e) => setCode(e.currentTarget.value)} />
      </Field>
      <div className="reasonedActions">
        <Button type="submit" size="sm" variant="save" disabled={busy}>
          {busy ? "Saving…" : "Save pet"}
        </Button>
      </div>
    </form>
  );
}
