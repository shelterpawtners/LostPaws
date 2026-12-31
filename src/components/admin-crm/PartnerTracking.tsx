import { useState } from "react";
import { Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import {
  stageText,
  today,
  type Stage,
  type Tracking,
} from "./partner-tracking";

/** Stage and next follow-up are saved together. */
export function TrackingForm({
  organizationId,
  tracking,
  onSaved,
  onCancel,
}: {
  organizationId: string;
  tracking?: Tracking;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [stage, setStage] = useState<Stage>(tracking?.stage ?? "new");
  const [followUp, setFollowUp] = useState(tracking?.next_follow_up_on ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function save() {
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("platform_set_partner_tracking", {
      p_organization_id: organizationId,
      p_stage: stage,
      p_next_follow_up_on: followUp || null,
    });
    setBusy(false);
    if (error) setProblem(error.message || "That could not be saved.");
    else onSaved();
  }

  return (
    <form
      className="reasonedForm"
      aria-label="Stage and follow-up"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      noValidate
    >
      <Field label="Stage">
        <select
          autoFocus
          value={stage}
          onChange={(e) => setStage(e.currentTarget.value as Stage)}
        >
          {Object.entries(stageText).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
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
          value={followUp}
          onChange={(e) => setFollowUp(e.currentTarget.value)}
        />
      </Field>
      <div className="reasonedActions">
        <Button type="submit" size="sm" variant="save" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
