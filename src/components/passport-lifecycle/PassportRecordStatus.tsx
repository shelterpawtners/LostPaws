import { Button } from "../../design/ui";
import { useRef } from "react";
import { Link } from "react-router-dom";
import {
  lifecycleRpc,
  type PassportLifecycle,
} from "../../lib/passport-lifecycle";
import {
  ActionFeedback,
  ConfirmAction,
  useLifecycleAction,
} from "./LifecycleForms";

// issue 252 E3: the primary Guardian archives a pet record through
// set_pet_record_status. Archiving keeps every record and guardianship; it only
// hides the pet from the dashboard until the primary restores it. Withdrawal
// stays an administrator action.
export function PassportRecordStatus({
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
    "Only the primary Guardian can archive or restore this pet.",
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const primary = data.guardian.relationship === "primary";
  const { record_status: status, status_revision: revision } = data.pet;
  const busy = action.pending || refreshing;

  function change(next: "archive" | "restore", done: string) {
    void action.run(async () => {
      await lifecycleRpc("set_pet_record_status", {
        p_pet_id: petId,
        p_action: next,
        p_expected_revision: revision,
      });
      heading.current?.focus();
      reload();
      return done;
    });
  }

  return (
    <section
      className="panel lifecycleStack"
      aria-labelledby="passport-record-status"
    >
      <h2 id="passport-record-status" tabIndex={-1} ref={heading}>
        Pet record
      </h2>
      {status === "active" && <p>This pet shows on your dashboard.</p>}
      {status === "archived" && (
        <p>
          This pet is archived. It is hidden from your dashboard, and its
          records are kept.
        </p>
      )}
      {status === "withdrawn" && (
        <p>
          An administrator withdrew this pet record. Contact support to ask
          about it.
        </p>
      )}
      {primary && status === "active" && (
        <ConfirmAction
          label="Archive this pet"
          confirm="Confirm archive"
          pending={busy}
          onConfirm={() =>
            change(
              "archive",
              "Pet archived. It no longer shows on your dashboard.",
            )
          }
        >
          Archiving hides this pet from your dashboard. Records, guardians and
          the adoption history stay saved, and you can restore the pet here at
          any time.
        </ConfirmAction>
      )}
      {primary && status === "archived" && (
        <Button
          variant="secondary"
          type="button"
          disabled={busy}
          onClick={() =>
            change("restore", "Pet restored. It shows on your dashboard again.")
          }
        >
          {action.pending ? "Restoring…" : "Restore this pet"}
        </Button>
      )}
      {!primary && status !== "withdrawn" && (
        <p>Only the primary Guardian can archive or restore this pet.</p>
      )}
      <ActionFeedback action={action} reload={reload} />
      {status === "archived" &&
        action.result.message &&
        !action.result.isError && (
          <Link to="/dashboard">Go to your dashboard</Link>
        )}
    </section>
  );
}
