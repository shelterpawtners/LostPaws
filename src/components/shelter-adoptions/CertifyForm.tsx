import { useState, type FormEvent } from "react";
import { Button, Field } from "../../design/ui";
import { healthFactLabels, type HealthFact } from "../../lib/shelter-pets";
import { today } from "./shared";

/** Step 3: a staff member vouches for the facts, with dated health facts. */
export function CertifyForm({
  initial,
  onSubmit,
}: {
  initial: HealthFact[];
  /** Resolves to an error message, or nothing once certified. */
  onSubmit: (facts: HealthFact[]) => Promise<string | undefined>;
}) {
  const [dates, setDates] = useState<Record<string, string>>(() =>
    Object.fromEntries(initial.map((f) => [f.fact, f.reported_on])),
  );
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (Object.values(dates).some((value) => !value))
      return setError("Give each health fact a date.");
    if (!agreed) return setError("Check the statement to certify.");
    setBusy(true);
    setError("");
    const problem = await onSubmit(
      Object.entries(dates).map(([fact, reported_on]) => ({
        fact,
        reported_on,
      })),
    );
    setBusy(false);
    if (problem) setError(problem);
    else setAgreed(false);
  }

  return (
    <form className="adoptionForm" onSubmit={submit} noValidate>
      <fieldset className="healthFacts">
        <legend>Health facts your shelter has on record</legend>
        <p className="adoptionForm__note">
          Optional. Kept for your shelter, and not shown to Guardians or the
          public.
        </p>
        {healthFactLabels.map(([fact, label]) => (
          <div key={fact} className="healthFacts__row">
            <label className="adoptionForm__consent">
              <input
                type="checkbox"
                checked={fact in dates}
                onChange={(e) =>
                  setDates((d) => {
                    const next = { ...d };
                    if (e.target.checked) next[fact] = today();
                    else delete next[fact];
                    return next;
                  })
                }
              />
              <span>{label}</span>
            </label>
            {fact in dates && (
              <Field label={`${label} date`}>
                <input
                  type="date"
                  max={today()}
                  value={dates[fact]}
                  onChange={(e) =>
                    setDates((d) => ({ ...d, [fact]: e.target.value }))
                  }
                />
              </Field>
            )}
          </div>
        ))}
      </fieldset>
      <label className="adoptionForm__consent">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        <span>
          I confirm this pet is in our shelter’s care and these details are our
          own. <em>(Placeholder wording, awaiting attorney review.)</em>
        </span>
      </label>
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
      <div className="adoptionForm__actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Certify"}
        </Button>
      </div>
    </form>
  );
}
