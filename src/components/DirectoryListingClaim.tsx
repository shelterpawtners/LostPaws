import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button, Card, Field } from "../design/ui";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { claimLinkReturnPath } from "../lib/claim-link";
import { supabase } from "../lib/supabase";
import { ClaimEmailVerification } from "./ClaimEmailVerification";
import type { DirectoryListing } from "./DirectoryListings";

type Claim = { id: string; status: string };
const messages: Record<string, string> = {
  approved: "Claim approved.",
  declined: "Previous claim declined.",
  superseded: "Previous claim closed.",
  withdrawn: "Previous claim withdrawn.",
};
const rejectionMessages: Record<string, string> = {
  already_claimed: "This business is already managed. Ask its team for access.",
  listing_unavailable: "This listing is no longer available to claim.",
  already_decided: "This claim has already been decided.",
};
const finishMessages: Record<string, string> = {
  link_expired:
    "Your email link is more than 30 minutes old. Sign out and request a new link, or submit the claim below for our team to review.",
  email_not_eligible:
    "The email on this account doesn’t match this listing. Submit the claim below and add proof for our team to review.",
  email_unconfirmed: "Confirm your email first, then open this page again.",
};

export function DirectoryListingClaim({
  listing,
  userId,
  returnPath,
  existingClaimOnly = false,
  shelterClaim = false,
}: {
  listing: DirectoryListing;
  userId: string | null | undefined;
  returnPath?: string;
  existingClaimOnly?: boolean;
  shelterClaim?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const search = new URLSearchParams(location.search);
  const finishRole =
    search.get("finish") === "email" ? (search.get("role") ?? "").trim() : "";
  const finishing = useRef(false);
  const [claims, setClaims] = useState<Claim[] | "error">();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => heading.current?.focus(), []);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;
    let current = true;
    void (async () => {
      try {
        const { data, error } = await client
          .from("organization_access_requests")
          .select("id,status")
          .eq("requester_id", userId)
          .eq("directory_listing_id", listing.listing_id)
          .eq("request_type", "ownership_claim")
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (current) setClaims(data ?? []);
      } catch {
        if (current) setClaims("error");
      }
    })();
    return () => {
      current = false;
    };
  }, [attempt, listing.listing_id, userId]);

  const latest = Array.isArray(claims) ? claims[0] : undefined;
  const pending = Array.isArray(claims)
    ? claims.find((claim) => claim.status === "pending")
    : undefined;

  const updateClaimStatus = useCallback(
    (status: string) => {
      if (!pending) return;
      setClaims((current) =>
        Array.isArray(current)
          ? current.map((claim) =>
              claim.id === pending.id ? { ...claim, status } : claim,
            )
          : current,
      );
      heading.current?.focus();
    },
    [pending],
  );

  // Back from the emailed link: finish the claim once, then drop the
  // finishing parameters from the address.
  useEffect(() => {
    const client = supabase;
    if (
      !client ||
      !userId ||
      !finishRole ||
      finishing.current ||
      !Array.isArray(claims) ||
      existingClaimOnly ||
      listing.listing_status === "claimed"
    )
      return;
    finishing.current = true;
    const clean = new URLSearchParams(location.search);
    clean.delete("finish");
    clean.delete("role");
    const done = () =>
      navigate(`${location.pathname}?${clean}`, { replace: true });
    if (claims.some((claim) => claim.status === "pending")) {
      done();
      return;
    }
    setBusy(true);
    void (async () => {
      try {
        const { data, error } = await client.rpc(
          "claim_listing_with_verified_email",
          { p_listing_id: listing.listing_id, p_role_title: finishRole },
        );
        if (error) {
          setError(
            finishMessages[error.hint] ??
              rejectionMessages[error.hint] ??
              "Your claim could not be finished. Submit it below instead.",
          );
          return;
        }
        const request = data?.[0];
        if (request?.request_id) {
          setClaims([{ id: request.request_id, status: "pending" }]);
          setNotice(
            "Email verified. Your claim is waiting for our team’s review.",
          );
        }
      } catch {
        setError("Your claim could not be finished. Submit it below instead.");
      } finally {
        setBusy(false);
        done();
        heading.current?.focus();
      }
    })();
  }, [
    claims,
    existingClaimOnly,
    finishRole,
    listing.listing_id,
    listing.listing_status,
    location.pathname,
    location.search,
    navigate,
    userId,
  ]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !userId || busy || existingClaimOnly) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const role = String(fields.get("role")).trim();
    if (!role) return setError("Enter your role at this business.");
    setBusy(true);
    setError("");
    setNotice("");
    const fallback = "Your claim could not be submitted. Try again.";
    try {
      const { data, error } = await supabase.rpc("submit_organization_claim", {
        p_listing_id: listing.listing_id,
        p_role_title: role,
        p_message: String(fields.get("message")).trim() || undefined,
      });
      if (error) return setError(rejectionMessages[error.hint] ?? fallback);
      const request = data?.[0];
      if (!request?.request_id) return setError(fallback);
      setClaims([{ id: request.request_id, status: "pending" }]);
      setNotice(
        request.changed
          ? "Claim submitted for review."
          : "You already submitted this claim.",
      );
      if (form.contains(document.activeElement)) heading.current?.focus();
    } catch {
      setError(fallback);
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(requestId: string) {
    if (!supabase || !userId || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const fallback = "Your claim could not be withdrawn. Try again.";
    try {
      const { error } = await supabase.rpc("withdraw_organization_claim", {
        p_request_id: requestId,
      });
      if (error) {
        setAttempt((value) => value + 1);
        return setError(rejectionMessages[error.hint] ?? fallback);
      }
      setClaims([{ id: requestId, status: "withdrawn" }]);
      setNotice("Claim withdrawn.");
    } catch {
      setError(fallback);
    } finally {
      setBusy(false);
    }
  }

  const returnQuery = new URLSearchParams({
    browse: "listings",
    claim: listing.listing_id,
    name: listing.display_name,
  });
  const claimReturn = returnPath ?? `/directory?${returnQuery}`;
  const signIn = `/login?next=${encodeURIComponent(claimReturn)}`;
  // Shelters and businesses register as themselves, never as a Guardian.
  const signUp = `/register?${new URLSearchParams({
    type: shelterClaim ? "shelter" : "petbiz",
    next: claimReturn,
  })}`;
  const organization = shelterClaim ? "organization" : "business";
  return (
    <Card
      as="section"
      className="dirListingClaim"
      aria-labelledby="directory-claim-heading"
    >
      <h2 id="directory-claim-heading" tabIndex={-1} ref={heading}>
        Claim {listing.display_name}
      </h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {userId === null ? (
        <>
          <ClaimByEmailLink
            listing={listing}
            organization={organization}
            shelterClaim={shelterClaim}
            claimReturn={claimReturn}
          />
          <h3>Can’t use a matching email?</h3>
          <p>Sign in to claim with proof for our team to review instead.</p>
          <div className="dirListingActions">
            <Button to={signIn} variant="secondary">
              Sign in to claim
            </Button>
          </div>
          <p>
            New to ShelterPawtners?{" "}
            <Link to={signUp}>
              Create a free {shelterClaim ? "shelter" : "business"} account
            </Link>
            . After you confirm your email, you’ll come back here to finish the
            claim.
          </p>
        </>
      ) : claims === "error" ? (
        <>
          <p role="status">Your claim status could not load.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setClaims(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            Retry claim status
          </Button>
        </>
      ) : !claims || !userId ? (
        <p role="status">Checking your claim status…</p>
      ) : pending ? (
        <>
          <p>
            Claim pending review. You can manage this listing after approval.
          </p>
          <ClaimEmailVerification
            key={`email-${pending.id}`}
            requestId={pending.id}
            busy={busy}
            setBusy={setBusy}
            onClaimStatus={updateClaimStatus}
          />
          <ClaimEvidence
            key={pending.id}
            requestId={pending.id}
            userId={userId}
            busy={busy}
            setBusy={setBusy}
          />
          <Button
            variant="cancel"
            disabled={busy}
            onClick={() => void withdraw(pending.id)}
          >
            Withdraw claim
          </Button>
        </>
      ) : listing.listing_status === "claimed" ||
        latest?.status === "approved" ? (
        <p role="status">
          {latest?.status === "approved"
            ? messages.approved
            : rejectionMessages.already_claimed}
        </p>
      ) : existingClaimOnly ? (
        <p role="status">A claim on this page is being reviewed.</p>
      ) : (
        <form className="dirClaimForm" onSubmit={submit}>
          {latest && !notice && <p>{messages[latest.status]}</p>}
          <p>
            Tell us your role at this {organization}.{" "}
            {shelterClaim
              ? "A ShelterPawtners administrator will review your claim after email verification."
              : "We’ll review your request before granting access."}
          </p>
          <Field label={`Your role at the ${organization}`}>
            <input name="role" required maxLength={120} />
          </Field>
          <Field label="Message (optional)">
            <textarea name="message" rows={3} maxLength={1000} />
          </Field>
          <Button type="submit" variant="secondary" aria-disabled={busy}>
            {busy ? "Submitting…" : "Submit claim"}
          </Button>
        </form>
      )}
    </Card>
  );
}

function ClaimByEmailLink({
  listing,
  organization,
  shelterClaim,
  claimReturn,
}: {
  listing: DirectoryListing;
  organization: string;
  shelterClaim: boolean;
  claimReturn: string;
}) {
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [feedback, setFeedback] = useState("");
  const sentStatus = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sentTo) sentStatus.current?.focus();
  }, [sentTo]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = supabase;
    if (!client || busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const email = value("email").toLowerCase();
    const role = value("role");
    if (!value("name") || !role || !email)
      return setFeedback("Enter your name, role and work email.");
    setBusy(true);
    setFeedback("");
    try {
      const { data: eligibility, error } = await client.rpc(
        "claim_email_eligibility",
        { p_listing_id: listing.listing_id, p_email: email },
      );
      if (error) throw error;
      if (eligibility === "unavailable")
        return setFeedback(rejectionMessages.listing_unavailable);
      if (eligibility !== "eligible")
        return setFeedback(
          `That email doesn’t match this listing. Use the email listed on this page, or an address at the ${organization}’s own website.`,
        );
      const { error: sendError } = await client.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${location.origin}${claimLinkReturnPath(claimReturn, role)}`,
          data: {
            full_name: value("name"),
            onboarding_type: shelterClaim ? "shelter" : "petbiz",
          },
        },
      });
      if (sendError) {
        return setFeedback(
          sendError.status === 429
            ? "Too many emails were sent just now. Try again in a few minutes."
            : "The email could not be sent. Try again.",
        );
      }
      setSentTo(email);
    } catch {
      setFeedback("The email could not be sent. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sentTo)
    return (
      <div className="dirClaimForm">
        <p role="status" tabIndex={-1} ref={sentStatus}>
          Check {sentTo} for a link from ShelterPawtners. Open it within 30
          minutes, on this device or another, to finish your claim.
        </p>
        <p>
          The link signs you in. Our team reviews every claim before you can
          manage this page.
        </p>
        <Button variant="secondary" onClick={() => setSentTo("")}>
          Use a different email
        </Button>
      </div>
    );

  return (
    <form className="dirClaimForm" onSubmit={send}>
      <p>
        Work at this {organization}? Claim this page with your work email. No
        account needed.
      </p>
      {feedback && <p role="alert">{feedback}</p>}
      <Field label="Your name">
        <input name="name" required maxLength={120} autoComplete="name" />
      </Field>
      <Field label={`Your role at the ${organization}`}>
        <input name="role" required maxLength={120} />
      </Field>
      <Field
        label="Work email"
        help={`Use the email listed on this page, or an address at the ${organization}’s own website.`}
      >
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
        />
      </Field>
      <Button type="submit" aria-disabled={busy}>
        {busy ? "Sending…" : "Email me a claim link"}
      </Button>
    </form>
  );
}

const evidenceKinds = {
  business_license: "Business license",
  tax_document: "Tax document",
  utility_bill: "Utility bill",
  business_email: "Business email",
  website_admin: "Website administration",
  other: "Other",
};
const evidenceMime = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];

function ClaimEvidence({
  requestId,
  userId,
  busy,
  setBusy,
}: {
  requestId: string;
  userId: string;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const [receipt, setReceipt] = useState<{ path: string; kind: string }>();
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();

  async function attach(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("file");
    const validFile =
      file instanceof File &&
      evidenceMime.includes(file.type) &&
      file.size > 0 &&
      file.size <= 10 * 1024 * 1024;
    if (!receipt && !validFile) {
      return setFeedback({
        text: "Choose a PDF, JPEG, PNG or WEBP file up to 10 MB.",
        error: true,
      });
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      let uploaded = receipt;
      if (!uploaded && validFile) {
        const path = `${userId}/${crypto.randomUUID()}`;
        const { error } = await supabase.storage
          .from("organization-claim-evidence")
          .upload(path, file);
        if (error) throw error;
        uploaded = { path, kind: String(fields.get("kind")) };
        setReceipt(uploaded);
      }
      if (!uploaded) throw new Error("Missing upload receipt");
      const { error } = await supabase.rpc("attach_claim_evidence", {
        p_request_id: requestId,
        p_evidence_kind: uploaded.kind,
        p_storage_path: uploaded.path,
      });
      if (error) throw error;
      setReceipt(undefined);
      form.reset();
      setFeedback({ text: "Evidence attached for review.", error: false });
    } catch {
      setFeedback({
        text: "Evidence could not be attached. Try again.",
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details>
      <summary>Add private evidence (optional)</summary>
      <form className="dirClaimForm" onSubmit={attach}>
        <Field label="Evidence type">
          <select name="kind" disabled={Boolean(receipt) || busy}>
            {Object.entries(evidenceKinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Evidence file"
          help="Only platform reviewers can read your file. PDF, JPEG, PNG or WEBP, up to 10 MB."
        >
          <input
            name="file"
            type="file"
            accept={evidenceMime.join(",")}
            required={!receipt}
            disabled={Boolean(receipt) || busy}
          />
        </Field>
        {feedback && (
          <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
        )}
        <Button type="submit" variant="secondary" disabled={busy}>
          {busy ? "Attaching…" : "Attach evidence"}
        </Button>
      </form>
    </details>
  );
}
