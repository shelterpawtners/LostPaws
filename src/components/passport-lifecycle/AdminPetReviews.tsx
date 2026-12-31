import { Button } from "../../design/ui";
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  copyReview,
  downloadAdoptionEvidence,
  evidenceKinds,
  formatDate,
  formatTime,
  hasPlatformReviewAccess,
  lifecycleRpc,
  listAdoptionEvidence,
  listDeathReports,
  reviewPageSize,
  today,
  type NamedAdoptionEvidence,
  type DeathReport,
  type ReviewDecision,
} from "../../lib/passport-lifecycle";
import { FormStatus } from "../FormStatus";
import { ActionFeedback, useLifecycleAction } from "./LifecycleForms";
import {
  listShelterConfirmations,
  ShelterConfirmationReview,
} from "./ShelterConfirmationReview";
import { ShelterConfirmationRecord } from "./ShelterConfirmationRecord";
import { useLifecycleRead } from "./useLifecycleRead";
import "./passport-lifecycle.css";

export function AdminPetReviews({
  userId,
  children,
}: {
  userId: string;
  /** Shown to administrators above the review queues. */
  children?: ReactNode;
}) {
  const authorize = useCallback(
    () => hasPlatformReviewAccess(userId),
    [userId],
  );
  const {
    data: authorized,
    loading,
    failed,
    reload,
  } = useLifecycleRead(authorize);
  return (
    <section className="section shell narrow lifecycleStack">
      <h1>Administration</h1>
      {loading ? (
        <FormStatus message="Checking administrator access…" />
      ) : failed ? (
        <>
          <FormStatus
            message="Administrator access could not be checked."
            isError
          />
          <Button
            variant="secondary"
            className="lifecycleRetry"
            onClick={reload}
          >
            Retry access check
          </Button>
        </>
      ) : !authorized ? (
        <p>Only platform administrators can access these review queues.</p>
      ) : (
        <>
          {children}
          <ReviewQueue
            id="death-review-queue"
            title="Pending death reports"
            read={listDeathReports}
            death
            render={(row, reviewed, reloadQueue) => (
              <DeathReview
                report={row}
                reviewed={reviewed}
                reload={reloadQueue}
              />
            )}
          />
          <ReviewQueue
            id="adoption-review-queue"
            title="Pending adoption evidence"
            read={listAdoptionEvidence}
            render={(row, reviewed, reloadQueue) => (
              <EvidenceReview
                evidence={row}
                reviewed={reviewed}
                reload={reloadQueue}
              />
            )}
          />
          <ReviewQueue
            id="shelter-confirmation-queue"
            title="Shelter confirmations needing review"
            read={listShelterConfirmations}
            render={(row, reviewed, reload) => (
              <ShelterConfirmationReview
                confirmation={row}
                reviewed={reviewed}
                reload={reload}
              />
            )}
          />
        </>
      )}
    </section>
  );
}

function ReviewQueue<T extends { id: string }>({
  id,
  title,
  death = false,
  read,
  render,
}: {
  id: string;
  title: string;
  death?: boolean;
  read: (page: number) => Promise<T[]>;
  render: (
    item: T,
    reviewed: (message: string) => void,
    reload: () => void,
  ) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  const [message, setMessage] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const loadPage = useCallback(
    async () => ({ page, rows: await read(page) }),
    [read, page],
  );
  const { data, loading, failed, reload } = useLifecycleRead(loadPage);
  const rows = data?.page === page ? data.rows : undefined;
  const copy = death ? copyReview : (value: string) => value;

  function movePage(next: number) {
    setMessage("");
    setPage(next);
    reload();
    titleRef.current?.focus();
  }
  function reviewed(result: string) {
    setMessage(copy(result));
    titleRef.current?.focus();
    reload();
  }

  return (
    <section className="panel lifecycleStack" aria-labelledby={id}>
      <h2 id={id} tabIndex={-1} ref={titleRef}>
        {copy(title)}
      </h2>
      <FormStatus message={message} />
      {loading && <FormStatus message={copy("Loading pending reviews…")} />}
      {failed && (
        <>
          <FormStatus
            message={copy("The queue could not be loaded.")}
            isError
          />
          <Button
            variant="secondary"
            className="lifecycleRetry"
            onClick={reload}
          >
            {copy("Reload queue")}
          </Button>
        </>
      )}
      {rows?.length ? (
        <ul className="lifecycleList">
          {rows.slice(0, reviewPageSize).map((item) => (
            <li key={item.id} className="lifecycleInset lifecycleStack">
              {render(item, reviewed, reload)}
            </li>
          ))}
        </ul>
      ) : (
        !loading && !failed && <p>{copy("No pending reviews on this page.")}</p>
      )}
      {!loading &&
        !failed &&
        (page > 0 || (rows?.length ?? 0) > reviewPageSize) && (
          <div className="lifecycleActions">
            {page > 0 && (
              <Button variant="secondary" onClick={() => movePage(page - 1)}>
                {copy("Previous page")}
              </Button>
            )}
            {(rows?.length ?? 0) > reviewPageSize && (
              <Button variant="secondary" onClick={() => movePage(page + 1)}>
                {copy("Next page")}
              </Button>
            )}
          </div>
        )}
    </section>
  );
}

type ReviewCallbacks = {
  reviewed: (message: string) => void;
  reload: () => void;
};
function DeathReview({
  report,
  reviewed,
  reload,
}: ReviewCallbacks & { report: DeathReport }) {
  return (
    <>
      <h3>{copyReview(`Pet reference ${report.pet_id}`)}</h3>
      <dl className="lifecycleFacts">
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
        {report.guardian_note && (
          <>
            <dt>{copyReview("Guardian note")}</dt>
            <dd>{report.guardian_note}</dd>
          </>
        )}
      </dl>
      <ReviewForm
        death
        reload={reload}
        save={async (decision, date, note) => {
          await lifecycleRpc("review_pet_death_report", {
            p_death_record_id: report.id,
            p_decision: decision,
            p_death_date: date,
            p_note: note,
          });
          reviewed(
            decision === "verify"
              ? "Death report verified."
              : "Death report rejected.",
          );
        }}
      />
    </>
  );
}

function EvidenceReview({
  evidence,
  reviewed,
  reload,
}: ReviewCallbacks & { evidence: NamedAdoptionEvidence }) {
  const download = useLifecycleAction(
    "You do not have access to this evidence.",
  );
  return (
    <>
      <h3>{evidence.shelter_name}</h3>
      <dl className="lifecycleFacts">
        {evidence.pet_name && (
          <>
            <dt>Pet</dt>
            <dd>{evidence.pet_name}</dd>
          </>
        )}
        {evidence.guardian_name && (
          <>
            <dt>Guardian</dt>
            <dd>{evidence.guardian_name}</dd>
          </>
        )}
        <dt>Pet reference</dt>
        <dd>{evidence.pet_id}</dd>
        <dt>Evidence type</dt>
        <dd>{evidenceKinds[evidence.evidence_kind]}</dd>
        <dt>Submitted on</dt>
        <dd>
          <time dateTime={evidence.created_at}>
            {formatTime(evidence.created_at)}
          </time>
        </dd>
        {evidence.claimed_adoption_date && (
          <>
            <dt>Claimed adoption date</dt>
            <dd>
              <time dateTime={evidence.claimed_adoption_date}>
                {formatDate(evidence.claimed_adoption_date)}
              </time>
            </dd>
          </>
        )}
        {evidence.guardian_note && (
          <>
            <dt>Guardian note</dt>
            <dd>{evidence.guardian_note}</dd>
          </>
        )}
      </dl>
      {evidence.evidence_path ? (
        <Button
          variant="secondary"
          disabled={download.pending}
          onClick={() => {
            const path = evidence.evidence_path;
            if (path)
              void download.run(async () => {
                await downloadAdoptionEvidence(path);
                return "Evidence download started.";
              });
          }}
        >
          Download evidence file
        </Button>
      ) : (
        <p>No evidence file was submitted.</p>
      )}
      <ActionFeedback action={download} />
      <ShelterConfirmationRecord
        reviewId={evidence.id}
        proof={evidence.proof}
        reviewed={reviewed}
        reload={reload}
      />
      <ReviewForm
        reload={reload}
        save={async (decision, date, note) => {
          await lifecycleRpc("review_adoption_evidence", {
            p_evidence_review_id: evidence.id,
            p_decision: decision,
            p_adoption_date: date,
            p_note: note,
          });
          reviewed(
            decision === "verify"
              ? "Adoption evidence verified."
              : "Adoption evidence rejected.",
          );
        }}
      />
    </>
  );
}

function ReviewForm({
  death = false,
  reload,
  save,
}: {
  death?: boolean;
  reload: () => void;
  save: (
    decision: ReviewDecision,
    date?: string,
    note?: string,
  ) => Promise<void>;
}) {
  const [decision, setDecision] = useState<ReviewDecision | "">("");
  const [saved, setSaved] = useState(false);
  const action = useLifecycleAction(
    "Administrator access is required to save this review.",
    death,
  );
  const copy = death ? copyReview : (value: string) => value;
  return (
    <details className="gfAccordion">
      <summary>
        {copy(death ? "Review death report" : "Review adoption evidence")}
      </summary>
      <form
        className="gfAccordionBody gfFields"
        onSubmit={(event) => {
          event.preventDefault();
          if (!decision || saved) return;
          const data = new FormData(event.currentTarget);
          const note = String(data.get("note")).trim();
          if (decision === "reject" && !note)
            return action.problem("Enter a note to reject this submission.");
          const date =
            decision === "verify" ? String(data.get("date") || "") : "";
          void action.run(async () => {
            await save(decision, date || undefined, note || undefined);
            setSaved(true);
          });
        }}
      >
        <label>
          {copy("Review decision")}
          <select
            required
            value={decision}
            onChange={(event) =>
              setDecision(event.currentTarget.value as typeof decision)
            }
          >
            <option value="" disabled>
              {copy("Choose a decision")}
            </option>
            <option value="verify">{copy("Verify")}</option>
            <option value="reject">{copy("Reject")}</option>
          </select>
        </label>
        <label hidden={decision !== "verify"} className="lifecycleOptionalDate">
          {copy(
            death
              ? "Corrected date of death (optional)"
              : "Verified adoption date (optional)",
          )}
          <input
            name="date"
            type="date"
            max={today()}
            disabled={decision !== "verify"}
          />
        </label>
        <label>
          {copy(
            decision === "reject"
              ? "Review note (required to reject)"
              : "Review note (optional)",
          )}
          <textarea
            name="note"
            maxLength={1000}
            required={decision === "reject"}
          />
        </label>
        <Button variant="save" type="submit" disabled={action.pending || saved}>
          {copy(action.pending ? "Saving review…" : "Save review")}
        </Button>
        <ActionFeedback action={action} reload={reload} reviewCopy={death} />
      </form>
    </details>
  );
}
