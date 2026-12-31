import { Button, Field } from "../../design/ui";
import {
  formatDate,
  formatTime,
  lifecycleRpc,
  today,
  type AdoptionProof,
} from "../../lib/passport-lifecycle";
import { ActionFeedback, useLifecycleAction } from "./LifecycleForms";

const methods: Record<string, string> = {
  phone: "Phone",
  email: "Email",
  in_person: "In person",
  website_or_social: "Website or social message",
};

/** The shelter's confirmation of an adoption, or a form to record it. The
 * paperwork cannot be approved without one. */
export function ShelterConfirmationRecord({
  reviewId,
  proof,
  reviewed,
  reload,
}: {
  reviewId: string;
  proof?: AdoptionProof;
  reviewed: (message: string) => void;
  reload: () => void;
}) {
  const action = useLifecycleAction(
    "Another administrator has to record this confirmation.",
  );
  if (proof?.confirmation_source)
    return (
      <>
        <p>
          <strong>Confirmed by the shelter</strong> ·{" "}
          {[
            proof.confirmed_shelter_name,
            proof.confirmed_by,
            proof.confirmation_source === "shelter_reply"
              ? "their own reply"
              : methods[proof.method],
            formatTime(proof.confirmed_at),
            proof.reported_adoption_date &&
              `adopted ${formatDate(proof.reported_adoption_date)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {proof.note && <p>{proof.note}</p>}
        {!proof.shelter_name_matches && (
          <p>
            The paperwork names a different shelter. Add a review note to
            approve.
          </p>
        )}
      </>
    );
  return (
    <details className="gfAccordion">
      <summary>Record the shelter’s confirmation</summary>
      <form
        className="gfAccordionBody gfFields"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const text = (name: string) => String(data.get(name) ?? "").trim();
          if (!text("by") || !text("note"))
            return action.problem("Enter who confirmed and a note.");
          void action.run(async () => {
            await lifecycleRpc("platform_record_shelter_confirmation", {
              p_evidence_review_id: reviewId,
              p_method: text("method"),
              p_confirmed_by: text("by"),
              p_confirmed_at: new Date(text("when")).toISOString(),
              p_note: text("note"),
              p_adoption_date: text("date") || undefined,
            });
            reviewed("Shelter confirmation recorded.");
          });
        }}
      >
        <p>
          The paperwork can be approved once the shelter or rescue itself has
          confirmed the adoption.
        </p>
        <Field label="How they confirmed">
          <select name="method" required defaultValue="">
            <option value="" disabled>
              Choose one
            </option>
            {Object.entries(methods).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Who confirmed">
          <input name="by" required maxLength={200} autoComplete="off" />
        </Field>
        <Field label="When they confirmed">
          <input name="when" type="datetime-local" required />
        </Field>
        <Field label="Adoption date they gave (optional)">
          <input name="date" type="date" max={today()} />
        </Field>
        <Field label="Note">
          <textarea name="note" required maxLength={1000} />
        </Field>
        <Button type="submit" variant="save" disabled={action.pending}>
          {action.pending ? "Saving…" : "Save confirmation"}
        </Button>
        <ActionFeedback action={action} reload={reload} />
      </form>
    </details>
  );
}
