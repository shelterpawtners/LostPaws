import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
} from "../design/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { BadgeCheck, CircleSlash, Clock, ShieldCheck } from "lucide-react";
import { supabase as db } from "../lib/supabase";
import { LoadingState } from "./LoadingState";
import "./adoption-verification.css";

type VerificationContext = {
  shelter_name: string;
  pet_name: string;
  pet_name_at_adoption: string | null;
  approximate_adoption_date: string | null;
  verification_status: string;
  token_expires_at: string | null;
};

type FieldErrors = { responder_name?: string; adoption_date?: string };

/** Formats a date-only value (YYYY-MM-DD) without shifting it across time zones. */
export function formatDateOnly(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
  ).toLocaleDateString(undefined, { dateStyle: "long" });
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { dateStyle: "long" });
}

export function AdoptionVerificationResponder() {
  const { token = "" } = useParams();
  const [context, setContext] = useState<VerificationContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState<"confirmed" | "declined" | null>(
    null,
  );
  const outcomeHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!db || !token) {
      setLoading(false);
      return;
    }
    void db
      .rpc("adoption_verification_by_token", { p_token: token })
      .then(({ data, error }) => {
        setLoading(false);
        if (error) {
          setStatus("This verification link is unavailable.");
          return;
        }
        const row = Array.isArray(data) ? data[0] : null;
        setContext((row as VerificationContext | undefined) || null);
      });
  }, [token]);

  // Announce the outcome where focus rests once the response is recorded.
  useEffect(() => {
    if (completed) outcomeHeading.current?.focus();
  }, [completed]);

  async function respond(formElement: HTMLFormElement, confirmed: boolean) {
    if (!db || !token || !context || submitting) return;
    const form = new FormData(formElement);
    const adoptionDate = String(form.get("adoption_date") || "") || null;
    const responderName =
      String(form.get("responder_name") || "").trim() || null;
    if (confirmed) {
      const next: FieldErrors = {};
      if (!responderName)
        next.responder_name = "Enter your name to confirm the adoption.";
      if (!adoptionDate)
        next.adoption_date = "Enter the adoption date to confirm the adoption.";
      setErrors(next);
      const firstInvalid = (["responder_name", "adoption_date"] as const).find(
        (name) => next[name],
      );
      if (firstInvalid) {
        setStatus("");
        const control = formElement.elements.namedItem(firstInvalid);
        if (control instanceof HTMLElement) control.focus();
        return;
      }
    } else {
      setErrors({});
    }
    setSubmitting(true);
    setStatus(confirmed ? "Confirming adoption…" : "Recording response…");
    const { data, error } = await db.rpc("respond_to_adoption_verification", {
      p_token: token,
      p_confirmed: confirmed,
      p_adoption_date: adoptionDate,
      p_responder_name: responderName,
      p_responder_role: String(form.get("responder_role") || "") || null,
      p_notes: String(form.get("notes") || "") || null,
    });
    setSubmitting(false);
    if (error || data === "unavailable") {
      setStatus("This verification link is invalid, expired, or already used.");
      return;
    }
    setCompleted(confirmed ? "confirmed" : "declined");
    setStatus("");
  }

  if (loading) {
    return (
      <section className="shell avrPage">
        <Card>
          <LoadingState>Checking secure verification link…</LoadingState>
        </Card>
      </section>
    );
  }

  if (!context && !completed) {
    return (
      <section className="shell avrPage">
        <Card>
          <EmptyState
            headingLevel={1}
            title="Verification link unavailable"
            action={
              <Button variant="secondary" to="/support">
                Contact support
              </Button>
            }
          >
            This link is invalid, expired, revoked, or has already been used. No
            account or pet information has been exposed.
          </EmptyState>
        </Card>
      </section>
    );
  }

  if (completed) {
    const confirmed = completed === "confirmed";
    return (
      <section className="shell avrPage">
        <Card className="avrOutcome">
          <Badge
            tone={confirmed ? "success" : "neutral"}
            icon={
              confirmed ? (
                <BadgeCheck aria-hidden="true" />
              ) : (
                <CircleSlash aria-hidden="true" />
              )
            }
          >
            {confirmed ? "Confirmed" : "Not confirmed"}
          </Badge>
          <h1 ref={outcomeHeading} tabIndex={-1} className="avrOutcome__title">
            {confirmed
              ? "Shelter replied, we're checking it"
              : "Response complete"}
          </h1>
          <p>
            Thank you. The Guardian can now see the updated verification state
            in their private pet profile.
          </p>
        </Card>
        <section className="avrFree" aria-labelledby="avr-free-title">
          <h2 id="avr-free-title">Free for shelters and rescues</h2>
          <p>
            Organizations can create profiles, help pets carry verified history
            forward, and participate without paying to respond to verification
            requests.
          </p>
          <Button variant="secondary" to="/participate/shelters-and-rescues">
            Explore a free shelter account
          </Button>
        </section>
      </section>
    );
  }

  const request = context!;
  const petName = request.pet_name_at_adoption || request.pet_name;
  const pending = request.verification_status === "pending";

  return (
    <section className="shell avrPage">
      <PageHeader
        title={`Can ${request.shelter_name} confirm this adoption?`}
        lead="A Guardian asked you to confirm they adopted this pet from you. Check the details, then confirm or decline."
      />
      <p className="avrSecure">
        <ShieldCheck aria-hidden="true" />
        <span>
          Secure shelter response. No ShelterPawtners account is required, and
          this link reveals only the adoption context needed to respond.
        </span>
      </p>

      <div className="avrLayout">
        <Card as="section" className="avrRequest" aria-labelledby="avr-request">
          <div className="avrRequest__head">
            <h2 id="avr-request">Adoption request</h2>
            {pending ? (
              <Badge tone="warning" icon={<Clock aria-hidden="true" />}>
                Waiting for you
              </Badge>
            ) : null}
          </div>
          <dl className="avrFacts">
            <div>
              <dt>Pet</dt>
              <dd>{petName}</dd>
            </div>
            {request.approximate_adoption_date ? (
              <div>
                <dt>Guardian-provided approximate date</dt>
                <dd>{formatDateOnly(request.approximate_adoption_date)}</dd>
              </div>
            ) : null}
            {request.token_expires_at ? (
              <div>
                <dt>Secure link expires</dt>
                <dd>{formatTimestamp(request.token_expires_at)}</dd>
              </div>
            ) : null}
          </dl>
        </Card>

        <Card
          as="section"
          className="avrResponse"
          aria-labelledby="avr-response"
        >
          <form
            noValidate
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              void respond(event.currentTarget, true);
            }}
          >
            <h2 id="avr-response">Shelter or rescue response</h2>
            <p className="avrHint">
              Your name and the adoption date are needed to confirm. Declining
              needs neither.
            </p>
            <div className="avrFields">
              <Field label="Your name" error={errors.responder_name}>
                <input
                  name="responder_name"
                  autoComplete="name"
                  aria-required="true"
                />
              </Field>
              <Field label="Your role (optional)">
                <input
                  name="responder_role"
                  placeholder="Adoption coordinator, staff member…"
                />
              </Field>
              <Field
                label="Adoption date"
                help={
                  request.approximate_adoption_date
                    ? "Filled in from the Guardian's estimate. Change it if your records differ."
                    : undefined
                }
                error={errors.adoption_date}
              >
                <input
                  name="adoption_date"
                  type="date"
                  aria-required="true"
                  defaultValue={request.approximate_adoption_date || ""}
                />
              </Field>
              <Field label="Notes (optional)">
                <textarea name="notes" rows={4} />
              </Field>
            </div>
            <div className="avrActions">
              <Button
                variant="cancel"
                disabled={submitting}
                onClick={(event) => {
                  const form = event.currentTarget.form;
                  if (form) void respond(form, false);
                }}
              >
                I cannot confirm this adoption
              </Button>
              <Button variant="publish" type="submit" disabled={submitting}>
                Confirm this adoption
              </Button>
            </div>
            <p
              className="avrStatus"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {status}
            </p>
          </form>
        </Card>
      </div>
    </section>
  );
}
