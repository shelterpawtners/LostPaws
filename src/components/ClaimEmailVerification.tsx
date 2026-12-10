import { FunctionsHttpError } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Field } from "../design/ui";
import { supabase } from "../lib/supabase";

type Verification = {
  verification_id: string | null;
  state: string;
  destination_display: string | null;
  expires_at: string | null;
  attempts_left: number | null;
  sends_left: number | null;
  resend_after: string | null;
  reason_messages: string[];
  request_status: string;
};

type VerificationResult = {
  state: string;
  outcome?: string;
  reasons?: string[];
  request_status?: string;
};

const inputErrors: Record<string, string> = {
  mailbox_invalid: "Enter only the part of the business email before @.",
  domain_not_eligible:
    "This listing’s website cannot be used for email verification. Leave the mailbox blank to use its listed email.",
  pin_format: "Enter the six-digit code from your email.",
  channel_unavailable: "Email codes are unavailable right now.",
  already_decided: "This claim has already been decided.",
};

async function readStatus(requestId: string) {
  const { data, error } =
    (await supabase?.rpc("claim_verification_status", {
      p_request_id: requestId,
    })) ?? {};
  if (error || !data?.[0]) throw new Error("Verification status unavailable");
  return data[0] as Verification;
}

export function ClaimEmailVerification({
  requestId,
  busy,
  setBusy,
  onClaimStatus,
}: {
  requestId: string;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onClaimStatus: (status: string) => void;
}) {
  const [status, setStatus] = useState<Verification | "error">();
  const [readAttempt, setReadAttempt] = useState(0);
  const [manual, setManual] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [now, setNow] = useState(Date.now);
  const [retryAfter, setRetryAfter] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);

  useEffect(() => {
    let active = true;
    void readStatus(requestId).then(
      (value) => {
        if (active) setStatus(value);
      },
      () => {
        if (active) setStatus("error");
      },
    );
    return () => {
      active = false;
    };
  }, [requestId, readAttempt]);

  const verification = status === "error" ? undefined : status;
  const expired = verification?.expires_at
    ? Date.parse(verification.expires_at) <= now
    : false;
  const enterCode = verification?.state === "awaiting_pin" && !expired;
  const resendAt = Math.max(
    verification?.resend_after ? Date.parse(verification.resend_after) : 0,
    retryAfter,
  );
  const coolingDown = resendAt > now;

  useEffect(() => {
    if (!enterCode && !coolingDown) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [enterCode, coolingDown]);

  useEffect(() => {
    if (!busy && focusResult.current) {
      focusResult.current = false;
      if (enterCode) codeInput.current?.focus();
      else heading.current?.focus();
    }
  }, [enterCode, busy]);

  useEffect(() => {
    if (verification && verification.request_status !== "pending")
      onClaimStatus(verification.request_status);
  }, [verification, onClaimStatus]);

  async function perform(
    action: "start" | "resend" | "confirm",
    body: Record<string, string | null>,
  ) {
    if (!supabase || busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      const { data, error } =
        await supabase.functions.invoke<VerificationResult>(
          "claim-verification/" + action,
          { body },
        );
      if (error) throw error;
      if (!data) throw new Error("Missing verification response");
      focusResult.current = true;
      if (data.request_status && data.request_status !== "pending") {
        onClaimStatus(data.request_status);
        return;
      }
      if (
        data.outcome === "manual_review" &&
        data.reasons?.includes("channel_unavailable")
      ) {
        setManual(true);
        return;
      }
      if (data.outcome === "delivery_failed") {
        setFeedback({
          text: "The email could not be sent.",
          error: true,
        });
      } else if (data.state === "wrong") {
        setFeedback({
          text: "That code did not match. Try again.",
          error: true,
        });
      } else if (data.outcome === "sent") {
        setFeedback({ text: "Verification code sent." });
      }
    } catch (error) {
      let message = "Email verification could not be updated. Try again.";
      if (error instanceof FunctionsHttpError) {
        const response = error.context as Response;
        const details = await response.json().catch(() => null);
        if (response.status === 429) {
          const seconds = Number(details?.retry_after);
          setRetryAfter(Date.now() + 1000 * (seconds > 0 ? seconds : 60));
          message = "Please wait before requesting another code.";
        } else if (response.status === 401) {
          message = "Sign in again to continue email verification.";
        } else if (typeof details?.code === "string") {
          if (Object.hasOwn(inputErrors, details.code))
            message = inputErrors[details.code];
        }
      }
      setFeedback({ text: message, error: true });
    } finally {
      // Reconcile even after a network error. The server may have applied the action.
      try {
        setStatus(await readStatus(requestId));
      } catch {
        setStatus("error");
      }
      setNow(Date.now());
      setBusy(false);
    }
  }

  function submitDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    void perform("start", {
      request_id: requestId,
      business_name: value("businessName"),
      street_address: value("streetAddress"),
      postal_code: value("postalCode"),
      channel: "email",
      domain_mailbox: value("mailbox") || null,
    });
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verification?.verification_id) return;
    const form = event.currentTarget;
    const pin = String(new FormData(form).get("pin"));
    form.reset();
    void perform("confirm", {
      verification_id: verification.verification_id,
      pin,
    });
  }

  const canStart =
    !manual &&
    (verification?.state === "none" ||
      verification?.state === "ready_to_send" ||
      verification?.state === "expired" ||
      expired);

  return (
    <section
      className="dirClaimVerification"
      aria-labelledby="claim-email-heading"
    >
      <h3 id="claim-email-heading" ref={heading} tabIndex={-1}>
        Verify by email
      </h3>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
      )}
      {verification?.reason_messages?.map((reason) => (
        <p key={reason}>{reason}</p>
      ))}
      {!status ? (
        <p role="status">Checking email verification…</p>
      ) : status === "error" ? (
        <>
          <p role="status">Email verification status could not load.</p>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setStatus(undefined);
              setReadAttempt((value) => value + 1);
            }}
          >
            Retry verification status
          </Button>
        </>
      ) : enterCode ? (
        <form className="dirClaimForm" onSubmit={submitCode}>
          <p>
            Enter the code from your business email
            {status.destination_display && <> ({status.destination_display})</>}
            .
          </p>
          {status.attempts_left !== null && (
            <p role="status">{status.attempts_left} attempts remaining.</p>
          )}
          <Field label="Six-digit code">
            <input
              ref={codeInput}
              name="pin"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
            />
          </Field>
          <div className="dirListingActions">
            <Button type="submit" disabled={busy}>
              Verify code
            </Button>
            <Button
              variant="secondary"
              disabled={busy || coolingDown || !status.sends_left}
              onClick={() => {
                if (status.verification_id)
                  void perform("resend", {
                    verification_id: status.verification_id,
                  });
              }}
            >
              Resend code
            </Button>
          </div>
          {status.sends_left === 0 ? (
            <p>No resends remaining.</p>
          ) : coolingDown ? (
            <p>
              You can resend at{" "}
              {new Date(resendAt).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
                second: "2-digit",
              })}
              .
            </p>
          ) : null}
        </form>
      ) : canStart ? (
        <form className="dirClaimForm" onSubmit={submitDetails}>
          {(expired || status.state === "expired") && (
            <p>Your code expired. Request a new code or wait for review.</p>
          )}
          <p>
            Confirm the listing details to receive a code. You can also wait for
            manual review.
          </p>
          <Field label="Business or organization name">
            <input name="businessName" required maxLength={200} />
          </Field>
          <Field label="Street address">
            <input name="streetAddress" required maxLength={200} />
          </Field>
          <Field label="Postal code">
            <input name="postalCode" required maxLength={20} />
          </Field>
          <Field
            label="Business email mailbox (optional)"
            help="Leave blank to send to the listed email. To use a mailbox at the listed website’s domain, enter only the part before @."
          >
            <input
              name="mailbox"
              maxLength={64}
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
          {coolingDown && (
            <p>
              Try again after{" "}
              {new Date(resendAt).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
                second: "2-digit",
              })}
              .
            </p>
          )}
          <Button type="submit" disabled={busy || coolingDown}>
            Send verification code
          </Button>
        </form>
      ) : (
        <p role="status">
          {status.state === "verified"
            ? "Email verified. An administrator will review your claim."
            : "Your claim will be reviewed manually."}
        </p>
      )}
    </section>
  );
}
