import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Notice } from "../design/ui";
import {
  acceptBusinessTerms,
  readBusinessTermsStatus,
  type BusinessTermsStatus,
} from "../lib/business-approval";
import { BusinessTermsUpdate } from "./BusinessTermsUpdate";
import "./business-approval.css";

type Load =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "not_business" }
  | { state: "ready"; terms: BusinessTermsStatus };

/**
 * Issue 607: a new business goes live when an owner accepts the current terms.
 * Shows nothing for shelters and programs. Once the business is live it only
 * asks for a new signature when the terms change.
 */
export function BusinessTermsStep({
  organizationId,
  onStatus,
}: {
  organizationId: string;
  /** The business status, as soon as it is known and after acceptance. */
  onStatus?: (status: string | undefined) => void;
}) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [live, setLive] = useState(false);
  const [signed, setSigned] = useState(false);
  const report = useCallback(
    (status: string | undefined) => onStatus?.(status),
    // The parent may pass a new function each render; only the business matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [organizationId],
  );

  useEffect(() => {
    let current = true;
    setLoad({ state: "loading" });
    setAgreed(false);
    void readBusinessTermsStatus(organizationId).then(
      (terms) => {
        if (!current) return;
        setLoad(terms ? { state: "ready", terms } : { state: "not_business" });
        report(terms?.organization_status);
      },
      () => {
        if (current) setLoad({ state: "failed" });
      },
    );
    return () => {
      current = false;
    };
  }, [attempt, organizationId, report]);

  async function accept(version: string) {
    if (busy) return;
    if (!agreed) {
      setProblem("Tick the box to accept the terms.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      const result = await acceptBusinessTerms(organizationId, version);
      if (result.organization_status === "active") {
        setLive(true);
        report("active");
      } else setAttempt((count) => count + 1);
    } catch (error) {
      const hint =
        typeof error === "object" && error && "hint" in error
          ? error.hint
          : undefined;
      if (hint === "terms_not_published") {
        setAttempt((count) => count + 1);
        setProblem(
          "The terms changed since this page opened. Read the current version, then accept.",
        );
      } else
        setProblem(
          "We couldn’t save your acceptance. Nothing changed. Try again.",
        );
    } finally {
      setBusy(false);
    }
  }

  if (live)
    return (
      <Notice tone="success" title="Your business is live">
        <p>You accepted the terms. You can publish offers now.</p>
      </Notice>
    );
  if (load.state === "failed")
    return (
      <Notice tone="danger" title="We couldn’t check your business status">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setAttempt((count) => count + 1)}
        >
          Try again
        </Button>
      </Notice>
    );

  if (load.state !== "ready") return null;

  const { terms } = load;
  if (signed)
    return (
      <Notice tone="success" role="status" title="You signed the new terms">
        <p>Your business can keep publishing offers.</p>
      </Notice>
    );
  if (terms.organization_status === "active")
    return (
      <BusinessTermsUpdate
        key={terms.terms_version}
        organizationId={organizationId}
        terms={terms}
        onSigned={() => setSigned(true)}
        onChanged={() => setAttempt((count) => count + 1)}
      />
    );
  if (!["draft", "submitted"].includes(terms.organization_status))
    return (
      <Notice
        tone="warning"
        role="status"
        title={
          terms.organization_status === "suspended"
            ? "Your business is paused"
            : "Your business is not live"
        }
      >
        <p>
          {terms.organization_status === "suspended"
            ? "Guardians can’t see it, and claimed codes can’t be used for now."
            : "Guardians can’t see it."}{" "}
          <Link to="/support">Contact support</Link> to sort it out.
        </p>
      </Notice>
    );
  if (terms.accepted_version && !terms.can_accept)
    return (
      <Notice tone="info" title="Waiting for our check">
        <p>
          You accepted the terms. We’ll look at your business before it goes
          live. You can finish your profile while you wait.
        </p>
      </Notice>
    );

  return (
    <section className="panel businessTerms" aria-labelledby="business-terms">
      <h2 id="business-terms">
        {terms.can_accept
          ? "Accept the terms to go live"
          : "Your business is not live yet"}
      </h2>
      {terms.can_accept ? (
        <p>
          Your business goes live as soon as you accept. Until then Guardians
          can’t see it and you can’t publish offers.
        </p>
      ) : terms.terms_published ? (
        <p>
          An owner of this business needs to accept the terms. It goes live as
          soon as they do.
        </p>
      ) : (
        <p>
          The business terms aren’t ready to accept yet. This step opens here
          when they are. You can finish your profile now.
        </p>
      )}
      {terms.terms_body &&
        (terms.can_accept ? (
          <>
            <div
              className="businessTermsText"
              role="region"
              aria-label={terms.terms_title ?? "Business terms"}
              tabIndex={0}
            >
              {terms.terms_body}
            </div>
            <label className="businessTermsCheck">
              <input
                type="checkbox"
                checked={agreed}
                aria-describedby={
                  problem ? "business-terms-problem" : undefined
                }
                aria-invalid={problem && !agreed ? true : undefined}
                onChange={(event) => {
                  setAgreed(event.currentTarget.checked);
                  setProblem("");
                }}
              />
              <span>
                I have read these terms and accept them for this business.
              </span>
            </label>
          </>
        ) : (
          <details>
            <summary>
              {terms.terms_published
                ? "Read the terms"
                : "See the draft (not final)"}
            </summary>
            <div
              className="businessTermsText"
              role="region"
              aria-label={terms.terms_title ?? "Business terms"}
              tabIndex={0}
            >
              {terms.terms_body}
            </div>
          </details>
        ))}
      {problem && (
        <p role="alert" id="business-terms-problem">
          {problem}
        </p>
      )}
      {terms.can_accept && terms.terms_version && (
        <>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void accept(terms.terms_version!)}
          >
            {busy ? "Saving…" : "Accept and go live"}
          </Button>
          <p>Terms version {terms.terms_version}</p>
        </>
      )}
    </section>
  );
}
