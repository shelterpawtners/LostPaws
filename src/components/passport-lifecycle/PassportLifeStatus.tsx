import { Button, Field } from "../../design/ui";
import { useRef } from "react";
import {
  copyReview,
  formatDate,
  formatTime,
  lifecycleRpc,
  today,
  type PassportLifecycle,
} from "../../lib/passport-lifecycle";
import {
  ActionFeedback,
  ConfirmAction,
  useLifecycleAction,
} from "./LifecycleForms";

export function PassportLifeStatus({
  petId,
  data,
  reload,
  refreshing,
}: {
  petId: string;
  data: PassportLifecycle;
  reload: () => void;
  refreshing: boolean;
}) {
  const action = useLifecycleAction(
    "Only the primary Guardian can change this report.",
    true,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const { report, transition } = data;
  const canReport =
    data.guardian.relationship === "primary" &&
    data.pet.record_status === "active" &&
    data.pet.life_status === "living";

  return (
    <section
      className="panel lifecycleStack"
      aria-labelledby="passport-life-status"
    >
      <h2 id="passport-life-status" tabIndex={-1} ref={heading}>
        {copyReview("Life status")}
      </h2>
      {report && (
        <dl className="lifecycleFacts">
          <dt>{copyReview("Death report status")}</dt>
          <dd>
            {copyReview(
              report.review_status === "verified"
                ? "Verified"
                : "Reported · awaiting review",
            )}
          </dd>
          <dt>{copyReview("Date of death")}</dt>
          <dd>
            <time dateTime={report.death_date}>
              {formatDate(report.death_date)}
            </time>
          </dd>
          <dt>{copyReview("Reported on")}</dt>
          <dd>
            <time dateTime={report.reported_at}>
              {formatTime(report.reported_at)}
            </time>
          </dd>
          {report.verified_at && (
            <>
              <dt>{copyReview("Verified on")}</dt>
              <dd>
                <time dateTime={report.verified_at}>
                  {formatTime(report.verified_at)}
                </time>
              </dd>
            </>
          )}
        </dl>
      )}
      {transition && (
        <div className="lifecycleInset lifecycleStack">
          <h3>{copyReview("Compassionate transition")}</h3>
          <dl className="lifecycleFacts">
            <dt>{copyReview("Starts on")}</dt>
            <dd>
              <time dateTime={transition.starts_on}>
                {formatDate(transition.starts_on)}
              </time>
            </dd>
            <dt>{copyReview("Ends on")}</dt>
            <dd>
              <time dateTime={transition.ends_on}>
                {formatDate(transition.ends_on)}
              </time>
            </dd>
          </dl>
          <p>
            {copyReview(
              "These dates are for information only. They do not grant benefits, eligibility, rewards or access.",
            )}
          </p>
        </div>
      )}
      {report?.review_status === "pending" &&
        data.guardian.relationship === "primary" && (
          <ConfirmAction
            label={copyReview("Withdraw report")}
            reviewCopy
            confirm={copyReview("Confirm withdrawal")}
            pending={action.pending || refreshing}
            onConfirm={() => {
              void action.run(async () => {
                await lifecycleRpc("withdraw_pet_death_report", {
                  p_death_record_id: report.id,
                });
                heading.current?.focus();
                reload();
                return "Report withdrawn.";
              });
            }}
          >
            {copyReview(
              "Withdrawing the report will change the pet’s recorded life status back to living.",
            )}
          </ConfirmAction>
        )}
      {canReport && (
        <details className="gfAccordion">
          <summary>{copyReview("Report a pet’s death")}</summary>
          <form
            className="gfAccordionBody gfFields"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const date = String(fields.get("date"));
              const note = String(fields.get("note")).trim();
              void action.run(async () => {
                await lifecycleRpc("report_pet_death", {
                  p_pet_id: petId,
                  p_death_date: date,
                  p_note: note || undefined,
                });
                heading.current?.focus();
                reload();
                return "Report submitted for review.";
              });
            }}
          >
            <p>
              {copyReview(
                "I’m sorry for your loss. Submitting this report marks your pet as deceased while an administrator reviews it.",
              )}
            </p>
            <Field label={copyReview("Date of death")}>
              <input name="date" type="date" max={today()} required />
            </Field>
            <Field label={copyReview("Note for the reviewer (optional)")}>
              <textarea name="note" maxLength={1000} />
            </Field>
            <Button
              type="submit"
              variant="primary"
              disabled={action.pending || refreshing}
            >
              {copyReview(
                action.pending ? "Submitting report…" : "Submit death report",
              )}
            </Button>
          </form>
        </details>
      )}
      {!report && !canReport && (
        <p>{copyReview("No death report is on this pet profile.")}</p>
      )}
      <ActionFeedback action={action} reload={reload} reviewCopy />
    </section>
  );
}
