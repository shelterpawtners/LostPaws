import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Field } from "../../design/ui";
import { claimEmailCheck } from "../../lib/claim-email";
import { supabase } from "../../lib/supabase";
import { requestDate } from "./OrganizationAccessRequests";
import "./requests.css";

export type ClaimQueueRow = {
  queue: "pending" | "pin_approved";
  request_id: string;
  listing_id: string;
  listing_name: string;
  organization_type_code: string;
  claimant_role_title: string | null;
  request_status: string;
  requested_at: string;
  verification_status: string | null;
  channel: string | null;
  manual_reasons: string[] | null;
  verified_at: string | null;
  verification_method: string | null;
  decided_at: string | null;
};

export type ClaimDetail = {
  requester_name: string;
  requester_email: string | null;
  claimant_role_title: string | null;
  message: string | null;
  listing_status: string;
  listing_city: string | null;
  listing_state: string | null;
  listing_email: string | null;
  listing_phone: string | null;
  listing_website: string | null;
};

type Evidence = {
  evidence_id: string;
  evidence_kind: string;
  storage_path: string;
  submitted_at: string;
};

const methods = {
  phone_callback: "Phone callback to the listing's public number",
  document_review: "Document review (uploaded evidence)",
  business_email_domain: "Business email on the listing's website domain",
  platform_known: "Known to our team",
} as const;
type Method = keyof typeof methods;

const evidenceText: Record<string, string> = {
  business_license: "Business license",
  tax_document: "Tax document",
  utility_bill: "Utility bill",
  business_email: "Business email",
  website_admin: "Website admin proof",
  other: "Other document",
};

const reasonText: Record<string, string> = {
  no_usable_destination: "No email on the listing to send a code to",
  contact_recently_changed: "The listing's contact details changed recently",
  shared_destination: "The listing shares contact details with another",
  manual_check: "Flagged for a manual check",
  organization_type: "Shelters and rescues are always checked by our team",
  claimant_velocity: "The account made other recent claims",
  new_account: "New account",
  send_budget_exhausted: "Daily code budget used up",
  demo_mismatch: "Demo and real records mixed",
  possible_duplicate: "The business may already be on ShelterPawtners",
  listing_incomplete: "The listing is missing address details",
};

const evidenceBucket = "organization-claim-evidence";

/**
 * Issue 252 P2: platform admins review listing claims. Until the claim PIN
 * email is live, every claim falls back here. Reads claim_review_queue,
 * claim_review_detail and claim_evidence_for_review; decisions go through
 * review_organization_claim, which records who decided, how the claimant was
 * verified and why.
 */
export function ClaimReviewAdmin() {
  const [rows, setRows] = useState<ClaimQueueRow[]>();
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(() => {
    if (!supabase) return () => undefined;
    let current = true;
    void supabase.rpc("claim_review_queue").then(({ data, error }) => {
      if (!current) return;
      if (error) setProblem("Listing claims could not be loaded.");
      else setRows((data as ClaimQueueRow[]) ?? []);
    });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => load(), [load]);

  const pending = rows?.filter((row) => row.queue === "pending") ?? [];
  const pinApproved = rows?.filter((row) => row.queue === "pin_approved") ?? [];

  return (
    <section className="panel requestQueue" aria-labelledby="claim-review">
      <h2 id="claim-review">Listing claims</h2>
      <p>
        People claiming a shelter, rescue or business listing. Check each
        claimant against the listing's public contact details before you
        approve. Approving makes them the owner.
      </p>
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading listing claims…</p>}
      {rows && pending.length === 0 && <p>No listing claims to review.</p>}
      {pending.length > 0 && (
        <ul className="requestList">
          {pending.map((row) => (
            <ClaimItem
              key={row.request_id}
              row={row}
              onDone={(message) => {
                setStatus(message);
                setRows((current) =>
                  current?.filter((r) => r.request_id !== row.request_id),
                );
              }}
              onStale={load}
            />
          ))}
        </ul>
      )}
      {pinApproved.length > 0 && (
        <details className="gfAccordion">
          <summary>
            Approved by code in the last 30 days ({pinApproved.length})
          </summary>
          <ul className="requestList gfAccordionBody">
            {pinApproved.map((row) => (
              <li key={row.request_id} className="requestItem">
                <div className="requestItemHead">
                  <h3>{row.listing_name}</h3>
                  <Badge tone="success">Approved by code</Badge>
                </div>
                <dl className="requestFacts">
                  <div>
                    <dt>Role</dt>
                    <dd>{row.claimant_role_title ?? "Not given"}</dd>
                  </div>
                  <div>
                    <dt>Approved</dt>
                    <dd>
                      {requestDate(row.verified_at ?? row.decided_at ?? "")}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ClaimItem({
  row,
  onDone,
  onStale,
}: {
  row: ClaimQueueRow;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<ClaimDetail | null>();
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [method, setMethod] = useState<Method | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const headingId = `claim-${row.request_id}`;
  // Shelters and rescues are checked by email, never by phone.
  const shelter = ["shelter", "rescue"].includes(row.organization_type_code);

  useEffect(() => {
    if (!open || detail !== undefined || !supabase) return;
    let current = true;
    void Promise.all([
      supabase.rpc("claim_review_detail", { p_request_id: row.request_id }),
      supabase.rpc("claim_evidence_for_review", {
        p_request_id: row.request_id,
      }),
    ]).then(([details, files]) => {
      if (!current) return;
      if (details.error || files.error) {
        setDetail(null);
        setProblem("Claim details could not be loaded.");
        return;
      }
      setDetail(((details.data as ClaimDetail[]) ?? [])[0] ?? null);
      setEvidence((files.data as Evidence[]) ?? []);
    });
    return () => {
      current = false;
    };
  }, [open, detail, row.request_id]);

  async function download(file: Evidence) {
    if (!supabase) return;
    setProblem("");
    const { data, error } = await supabase.storage
      .from(evidenceBucket)
      .download(file.storage_path);
    if (error || !data) {
      setProblem("That file could not be downloaded.");
      return;
    }
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.storage_path.split("/").pop() || "claim-evidence";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function decide(decision: "approve" | "decline") {
    if (!supabase || busy) return;
    setProblem("");
    if (decision === "approve" && !method)
      return setProblem("Choose how you checked this claimant.");
    if (decision === "decline" && !note.trim())
      return setProblem("Say why the claim is declined.");
    if (
      decision === "decline" &&
      !window.confirm(
        `Decline this claim for ${row.listing_name}? The listing goes back to unclaimed.`,
      )
    )
      return;
    setBusy(true);
    const { error } = await supabase.rpc("review_organization_claim", {
      p_request_id: row.request_id,
      p_decision: decision,
      p_verification_method: method || undefined,
      p_note: note.trim() || undefined,
    });
    setBusy(false);
    if (error) {
      setProblem(error.message || "The decision could not be saved.");
      if (error.hint === "already_decided") onStale();
      return;
    }
    onDone(
      decision === "approve"
        ? `Claim approved. ${detail?.requester_name ?? "The claimant"} now owns ${row.listing_name}.`
        : `Claim for ${row.listing_name} declined.`,
    );
  }

  const reasons = row.manual_reasons ?? [];
  return (
    <li className="requestItem" aria-labelledby={headingId}>
      <div className="requestItemHead">
        <h3 id={headingId}>{row.listing_name}</h3>
        <Badge tone="warning">Needs review</Badge>
      </div>
      <dl className="requestFacts">
        <div>
          <dt>Role</dt>
          <dd>{row.claimant_role_title ?? "Not given"}</dd>
        </div>
        <div>
          <dt>Requested</dt>
          <dd>{requestDate(row.requested_at)}</dd>
        </div>
        <div>
          <dt>Why it needs review</dt>
          <dd>
            {reasons.length
              ? reasons.map((code) => reasonText[code] ?? code).join("; ")
              : row.verification_status
                ? `Code check ${row.verification_status.replace(/_/g, " ")}`
                : "No code check started"}
          </dd>
        </div>
      </dl>
      {!open ? (
        <div className="requestActions">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setOpen(true)}
            aria-label={`Review claim for ${row.listing_name}`}
          >
            Review claim
          </Button>
        </div>
      ) : (
        <div className="requestQueue">
          {detail === undefined && <p>Loading claim details…</p>}
          {detail && (
            <dl className="requestFacts">
              <div>
                <dt>Claimant</dt>
                <dd>{detail.requester_name}</dd>
              </div>
              <div>
                <dt>Sign-in email</dt>
                <dd>{detail.requester_email ?? "Not available"}</dd>
              </div>
              {shelter && (
                <div>
                  <dt>Email check</dt>
                  <dd>
                    {claimEmailCheck(
                      detail.requester_email,
                      detail.listing_email,
                      detail.listing_website,
                    )}
                  </dd>
                </div>
              )}
              {detail.message && (
                <div>
                  <dt>Their message</dt>
                  <dd>{detail.message}</dd>
                </div>
              )}
              <div>
                <dt>Listing contact</dt>
                <dd>
                  {[
                    detail.listing_phone,
                    detail.listing_email,
                    [detail.listing_city, detail.listing_state]
                      .filter(Boolean)
                      .join(", "),
                  ]
                    .filter(Boolean)
                    .join(" · ") || "No public contact details"}
                </dd>
              </div>
              {detail.listing_website && (
                <div>
                  <dt>Listing website</dt>
                  <dd>
                    <a
                      href={detail.listing_website}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {detail.listing_website}
                    </a>
                  </dd>
                </div>
              )}
              <div>
                <dt>Documents</dt>
                <dd>
                  {evidence.length === 0
                    ? "None uploaded"
                    : evidence.map((file) => (
                        <Button
                          key={file.evidence_id}
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void download(file)}
                        >
                          Download{" "}
                          {evidenceText[file.evidence_kind] ?? "document"}
                        </Button>
                      ))}
                </dd>
              </div>
            </dl>
          )}
          {shelter && (
            <p>
              Before you approve: the claim email must match the email on the
              shelter’s official website or the city’s listing for it. Gmail or
              another free address counts only if that exact address is listed.
              Don’t verify by phone.
            </p>
          )}
          <Field label="How you checked the claimant (needed to approve)">
            <select
              value={method}
              onChange={(event) => setMethod(event.target.value as Method)}
            >
              <option value="">Choose…</option>
              {(Object.keys(methods) as Method[])
                .filter((key) => !shelter || key !== "phone_callback")
                .map((key) => (
                  <option key={key} value={key}>
                    {methods[key]}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Note (needed to decline)">
            <textarea
              value={note}
              maxLength={1000}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          {problem && <p role="alert">{problem}</p>}
          <div className="requestActions">
            <Button
              type="button"
              variant="save"
              size="sm"
              disabled={busy}
              onClick={() => void decide("approve")}
              aria-label={`Approve the claim for ${row.listing_name}`}
            >
              Approve
            </Button>
            <Button
              type="button"
              variant="cancel"
              size="sm"
              disabled={busy}
              onClick={() => void decide("decline")}
              aria-label={`Decline the claim for ${row.listing_name}`}
            >
              Decline
            </Button>
          </div>
        </div>
      )}
      {!open && problem && <p role="alert">{problem}</p>}
    </li>
  );
}
