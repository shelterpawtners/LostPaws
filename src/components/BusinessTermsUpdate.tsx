import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Notice } from "../design/ui";
import {
  acceptBusinessTerms,
  readBusinessTermsStatus,
  type BusinessTermsStatus,
} from "../lib/business-approval";
import { structuredOfferPath } from "../lib/structured-offer";
import { termsChanges } from "../lib/terms-changes";
import "./business-approval.css";

function longDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", { dateStyle: "long" });
}

function dueText(due: string) {
  return new Date(due) > new Date()
    ? `Sign by ${longDate(due)}. After that, a new offer needs the new signature.`
    : "New offers wait until an owner signs.";
}

function Changes({ before, after }: { before: string; after: string }) {
  const changes = termsChanges(before, after);
  if (!changes.length) return <p>Only the spacing or the version changed.</p>;
  return (
    <ul className="termsChanges" role="list">
      {changes.map(({ kind, text }, index) => (
        <li key={index} data-kind={kind}>
          <strong>{kind === "added" ? "Added" : "Removed"}</strong>
          {kind === "added" ? <ins>{text}</ins> : <del>{text}</del>}
        </li>
      ))}
    </ul>
  );
}

/**
 * A live business signs changed terms again (D-059 row 19). It shows what
 * changed since the version the business signed, then the full text.
 */
export function BusinessTermsUpdate({
  organizationId,
  terms,
  onSigned,
  onChanged,
}: {
  organizationId: string;
  terms: BusinessTermsStatus;
  onSigned: () => void;
  /** The version on screen is no longer the current one. */
  onChanged: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (!terms.signature_due_at) return null;

  async function sign() {
    if (busy || !terms.terms_version) return;
    if (!agreed) return setProblem("Tick the box to accept the new terms.");
    setBusy(true);
    setProblem("");
    try {
      await acceptBusinessTerms(organizationId, terms.terms_version);
      onSigned();
    } catch (error) {
      if (
        typeof error === "object" &&
        error &&
        "hint" in error &&
        error.hint === "terms_not_published"
      )
        onChanged();
      else
        setProblem(
          "We couldn’t save your signature. Nothing changed. Try again.",
        );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="panel businessTerms"
      aria-labelledby="business-terms-update"
    >
      <h2 id="business-terms-update">The business terms changed</h2>
      <p>
        {dueText(terms.signature_due_at)} Offers that are already live keep
        running.
      </p>
      {terms.accepted_body && terms.terms_body && (
        <>
          <h3>What changed since you signed</h3>
          <Changes before={terms.accepted_body} after={terms.terms_body} />
        </>
      )}
      <details open={!terms.accepted_body}>
        <summary>Read the full new terms</summary>
        <div
          className="businessTermsText"
          role="region"
          aria-label={terms.terms_title ?? "Business terms"}
          tabIndex={0}
        >
          {terms.terms_body}
        </div>
      </details>
      {terms.can_accept ? (
        <>
          <label className="businessTermsCheck">
            <input
              type="checkbox"
              checked={agreed}
              aria-describedby={
                problem ? "business-terms-update-problem" : undefined
              }
              aria-invalid={problem && !agreed ? true : undefined}
              onChange={(event) => {
                setAgreed(event.currentTarget.checked);
                setProblem("");
              }}
            />
            <span>
              I have read the new terms and accept them for this business.
            </span>
          </label>
          {problem && (
            <p role="alert" id="business-terms-update-problem">
              {problem}
            </p>
          )}
          <Button type="button" disabled={busy} onClick={() => void sign()}>
            {busy ? "Saving…" : "Accept the new terms"}
          </Button>
        </>
      ) : (
        <p>An owner of this business needs to accept them.</p>
      )}
      <p>Terms version {terms.terms_version}</p>
    </section>
  );
}

/** The reminder on the business home page, with the way to the terms. */
export function BusinessTermsUpdateNotice({
  organizationId,
}: {
  organizationId: string;
}) {
  const [due, setDue] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void readBusinessTermsStatus(organizationId).then(
      (terms) =>
        current &&
        setDue(
          terms?.organization_status === "active"
            ? (terms.signature_due_at ?? null)
            : null,
        ),
      () => current && setDue(null),
    );
    return () => {
      current = false;
    };
  }, [organizationId]);
  if (!due) return null;
  return (
    <Notice tone="warning" title="The business terms changed">
      <p>
        {dueText(due)}{" "}
        <Link to={structuredOfferPath}>See what changed and sign</Link>
      </p>
    </Notice>
  );
}
