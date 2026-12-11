import { Button, Field } from "../../design/ui";
import { useRef, useState } from "react";
import {
  evidenceAccept,
  evidenceFileError,
  evidenceKinds,
  formatDate,
  lifecycleRpc,
  today,
  uploadAdoptionEvidence,
  type EvidenceKind,
  type PassportLifecycle,
} from "../../lib/passport-lifecycle";
import { ActionFeedback, useLifecycleAction } from "./LifecycleForms";
import { ShelterPicker } from "../ShelterPicker";

export function PassportAdoptionEvidence({
  petId,
  userId,
  data,
  reload,
  refreshing,
}: {
  petId: string;
  userId: string;
  data: PassportLifecycle;
  reload: () => void;
  refreshing: boolean;
}) {
  const action = useLifecycleAction(
    "Only the primary Guardian can submit adoption evidence.",
  );
  const [file, setFile] = useState<File | null>(null);
  const uploaded = useRef<{ file: File; path: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shelterInput = useRef<HTMLInputElement>(null);
  const pending = data.evidence.find(
    (review) => review.review_status === "pending",
  );
  const latest = pending ?? data.evidence[0];
  const verified = Boolean(data.adoption);
  const canSubmit =
    data.guardian.relationship === "primary" && !verified && !pending;

  return (
    <section
      className="panel lifecycleStack"
      aria-labelledby="passport-evidence"
    >
      <h2 id="passport-evidence" tabIndex={-1} ref={heading}>
        Adoption evidence
      </h2>
      {data.adoption && (
        <p>
          <strong>Adoption verified</strong> · {data.adoption.shelter_name}
          {data.adoption.adoption_date && (
            <>
              {" "}
              ·{" "}
              <time dateTime={data.adoption.adoption_date}>
                {formatDate(data.adoption.adoption_date)}
              </time>
            </>
          )}
        </p>
      )}
      {latest && (
        <div className="lifecycleInset lifecycleStack">
          <p>
            <strong>
              {latest.review_status === "pending"
                ? "Evidence pending review"
                : latest.review_status === "rejected"
                  ? "Evidence rejected"
                  : "Evidence verified"}
            </strong>
            {" · "}
            {latest.shelter_name}
          </p>
          {latest.review_status === "rejected" && latest.review_note && (
            <p>{latest.review_note}</p>
          )}
        </div>
      )}
      {!latest && !verified && <p>No adoption evidence has been submitted.</p>}
      {canSubmit && (
        <details className="gfAccordion">
          <summary>Submit adoption evidence</summary>
          <form
            className="gfAccordionBody gfFields"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const fields = new FormData(form);
              const shelter = String(fields.get("shelter")).trim();
              if (!shelter)
                return action.problem("Enter the shelter or rescue name.");
              if (!file)
                return action.problem("Choose an adoption evidence file.");
              const issue = evidenceFileError(file);
              if (issue) return action.problem(issue);
              void action.run(async () => {
                if (uploaded.current?.file !== file) {
                  const path = await uploadAdoptionEvidence(userId, file);
                  uploaded.current = { file, path };
                }
                await lifecycleRpc("submit_adoption_evidence", {
                  p_pet_id: petId,
                  p_shelter_name: shelter,
                  p_evidence_kind: String(fields.get("kind")) as EvidenceKind,
                  p_claimed_adoption_date:
                    String(fields.get("date")) || undefined,
                  p_evidence_path: uploaded.current.path,
                  p_note: String(fields.get("note")).trim() || undefined,
                });
                uploaded.current = null;
                setFile(null);
                form.reset();
                heading.current?.focus();
                reload();
                return "Adoption evidence submitted for review.";
              });
            }}
          >
            <ShelterPicker
              describeFill={false}
              onPick={(contact) => {
                if (shelterInput.current)
                  shelterInput.current.value = contact.name;
              }}
            />
            <Field label="Shelter or rescue name">
              <input
                ref={shelterInput}
                name="shelter"
                required
                maxLength={200}
                autoComplete="organization"
              />
            </Field>
            <Field label="Evidence type">
              <select name="kind" required defaultValue="">
                <option value="" disabled>
                  Choose an evidence type
                </option>
                {Object.entries(evidenceKinds).map(([kind, label]) => (
                  <option key={kind} value={kind}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Adoption date (optional)">
              <input name="date" type="date" max={today()} />
            </Field>
            <Field label="Evidence file">
              <input
                name="file"
                type="file"
                accept={evidenceAccept}
                required
                aria-describedby="evidence-file-hint"
                onChange={(event) =>
                  setFile(event.currentTarget.files?.[0] ?? null)
                }
              />
            </Field>
            <p id="evidence-file-hint" className="gfHint">
              PDF, JPEG or PNG, up to 10 MB. Choose a document that shows the
              adoption.
            </p>
            <Field label="Note for the reviewer (optional)">
              <textarea name="note" maxLength={1000} />
            </Field>
            <Button
              type="submit"
              variant="primary"
              disabled={action.pending || refreshing}
            >
              {action.pending
                ? "Submitting evidence…"
                : "Upload and submit evidence"}
            </Button>
          </form>
        </details>
      )}
      <ActionFeedback action={action} reload={reload} />
    </section>
  );
}
