import { useState, type FormEvent } from "react";
import { Button, Field } from "../../design/ui";
import { cleanReportCard, type ReportCard } from "../../lib/adopted-out";

/** Step 2: what the shelter knows about the pet. No medical history. */
export function ReportCardForm({
  initial,
  onSubmit,
}: {
  initial: ReportCard;
  /** Resolves to an error message, or nothing once saved. */
  onSubmit: (card: ReportCard) => Promise<string | undefined>;
}) {
  const [card, setCard] = useState<ReportCard>({
    weight_unit: "lb",
    ...initial,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof ReportCard, value: string) =>
    setCard((c) => ({ ...c, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const cleaned = cleanReportCard(card);
    if (Object.keys(cleaned).length === 0 && !Object.keys(initial).length)
      return setError("Fill in at least one thing you know.");
    setBusy(true);
    setError("");
    const problem = await onSubmit(cleaned);
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <form className="adoptionForm" onSubmit={submit} noValidate>
      <fieldset>
        <legend className="workspaceHidden">Report card</legend>
        <p className="adoptionForm__note">
          What you know about the pet. Leave out medical history.
        </p>
        <Field label="Colour and markings">
          <input
            maxLength={100}
            value={card.color_markings ?? ""}
            onChange={(e) => set("color_markings", e.target.value)}
          />
        </Field>
        <div className="adoptionForm__row">
          <Field label="Weight">
            <input
              inputMode="decimal"
              maxLength={5}
              value={card.weight ?? ""}
              onChange={(e) => set("weight", e.target.value)}
            />
          </Field>
          <Field label="Unit">
            <select
              value={card.weight_unit ?? "lb"}
              onChange={(e) => set("weight_unit", e.target.value)}
            >
              <option value="lb">lb</option>
              <option value="kg">kg</option>
            </select>
          </Field>
        </div>
        <Field label="Spayed or neutered">
          <select
            value={card.altered_status ?? ""}
            onChange={(e) => set("altered_status", e.target.value)}
          >
            <option value="">Not recorded</option>
            <option value="spayed">Spayed</option>
            <option value="neutered">Neutered</option>
            <option value="unaltered">Not spayed or neutered</option>
            <option value="unknown">Unknown</option>
          </select>
        </Field>
        {(
          [
            ["good_with_dogs", "Good with dogs"],
            ["good_with_cats", "Good with cats"],
            ["good_with_kids", "Good with children"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label}>
            <select
              value={card[key] ?? ""}
              onChange={(e) => set(key, e.target.value)}
            >
              <option value="">Not recorded</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
              <option value="not_tested">Not tested</option>
            </select>
          </Field>
        ))}
        <Field label="Energy">
          <select
            value={card.energy_level ?? ""}
            onChange={(e) => set("energy_level", e.target.value)}
          >
            <option value="">Not recorded</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </Field>
        <Field label="Personality">
          <textarea
            rows={3}
            maxLength={500}
            value={card.personality ?? ""}
            onChange={(e) => set("personality", e.target.value)}
          />
        </Field>
        <Field label="Care notes" help="Feeding, routines, favourite things.">
          <textarea
            rows={3}
            maxLength={1000}
            value={card.care_notes ?? ""}
            onChange={(e) => set("care_notes", e.target.value)}
          />
        </Field>
      </fieldset>
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
      <div className="adoptionForm__actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save report card"}
        </Button>
      </div>
    </form>
  );
}
