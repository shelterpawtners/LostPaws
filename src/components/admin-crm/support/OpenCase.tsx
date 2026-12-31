import { useState } from "react";
import { Button, Field } from "../../../design/ui";
import { supabase } from "../../../lib/supabase";
import { typeText, urgencyText } from "./cases";

/** Opens a case for a member, for example after a call. Sends nothing. */
export function OpenCase({
  memberId,
  memberName,
  petId,
  onOpened,
}: {
  memberId: string;
  memberName: string;
  petId?: string;
  onOpened: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("card_use");
  const [severity, setSeverity] = useState("p3");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  if (!open)
    return (
      <div className="reasonedActions">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setOpen(true)}
        >
          Open a support case
        </Button>
      </div>
    );

  async function save() {
    if (busy) return;
    if (subject.trim().length < 3 || text.trim().length < 3)
      return setProblem("Add a subject and what happened.");
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("platform_open_support_case", {
      p_member_id: memberId,
      p_category: category,
      p_severity: severity,
      p_subject: subject.trim(),
      p_description: text.trim(),
      p_pet_id: petId ?? null,
    });
    setBusy(false);
    if (error) return setProblem(error.message || "That could not be saved.");
    setOpen(false);
    setSubject("");
    setText("");
    onOpened("The case is open.");
  }

  return (
    <form
      className="reasonedForm"
      aria-label={`Open a support case for ${memberName}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p>
        {memberName} can see this subject, text and status under their support
        requests. No email is sent.
      </p>
      <div className="crmContactFields">
        <Field label="Type">
          <select
            value={category}
            onChange={(e) => setCategory(e.currentTarget.value)}
          >
            {Object.entries(typeText).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Urgency">
          <select
            value={severity}
            onChange={(e) => setSeverity(e.currentTarget.value)}
          >
            {Object.entries(urgencyText).map(([value, [, name]]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Subject">
        <input
          maxLength={180}
          value={subject}
          onChange={(e) => setSubject(e.currentTarget.value)}
        />
      </Field>
      <Field label="What happened" error={problem}>
        <textarea
          rows={4}
          maxLength={8000}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
        />
      </Field>
      <div className="reasonedActions">
        <Button type="submit" size="sm" variant="save" disabled={busy}>
          {busy ? "Saving…" : "Open case"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => setOpen(false)}
        >
          Go back
        </Button>
      </div>
    </form>
  );
}
