import { useEffect, useRef, useState, type FormEvent } from "react";
import { Badge, Button, Field } from "../../design/ui";
import {
  emailInvitesEnabled,
  inviteStatus,
  type ShelterPet,
} from "../../lib/shelter-pets";
import { Facts, ReasonedActions } from "../workspace";
import {
  evidenceAccept,
  evidenceFileError,
} from "../../lib/passport-lifecycle";
import { AdoptionPaperwork, savePaperwork } from "./AdoptionPaperwork";
import { SignupCodeCard } from "./SignupCodeCard";
import { day, run, today } from "./shared";

type Done = (message: string) => Promise<void>;
type Activation = { activation_id: string; status: string };
type Code = { signup_code: string | null; status: string };

/** Step 5: name the Guardian, then hand over the code or email the invitation. */
export function GuardianStep({
  pet,
  shelterName,
  onDone,
}: {
  pet: ShelterPet;
  shelterName: string;
  /** Reloads the pet and shows the message. */
  onDone: Done;
}) {
  if (pet.pet_status === "adopted")
    return (
      <p className="petSteps__text">
        Adopted{pet.adopted_at ? ` on ${day(pet.adopted_at)}` : ""}. Their
        Guardian now manages this ShelterCARD, and their details are private.
      </p>
    );
  if (pet.pet_status === "waiting_for_guardian")
    return <Waiting pet={pet} shelterName={shelterName} onDone={onDone} />;
  if (!pet.can_name_guardian)
    return <p className="petSteps__text">No Guardian can be named.</p>;
  return <NameForm pet={pet} onDone={onDone} />;
}

function NameForm({ pet, onDone }: { pet: ShelterPet; onDone: Done }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [date, setDate] = useState(today);
  const [consent, setConsent] = useState(false);
  const [paperwork, setPaperwork] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const byEmail =
      (event.nativeEvent as SubmitEvent).submitter?.dataset.send === "email";
    if (!name.trim() || !email.trim() || !date)
      return setError("Add the Guardian’s name, email and adoption date.");
    if (!paperwork) return setError("Choose the adoption paperwork.");
    const fileProblem = evidenceFileError(paperwork);
    if (fileProblem) return setError(fileProblem);
    if (!consent)
      return setError("Confirm the Guardian asked for this invitation.");
    setBusy(true);
    setError("");
    const named = await run<Activation>("name_shelter_pet_guardian", {
      p_shelter_pet_id: pet.shelter_pet_id,
      p_guardian: {
        adopter_name: name,
        adopter_email: email,
        adoption_date: date,
        consent_basis: "adopter_requested",
      },
    });
    if (!named.row) {
      setBusy(false);
      return setError(named.error ?? "That didn’t save.");
    }
    if (named.row.status === "conflict") {
      setBusy(false);
      return void onDone("Saved, but this adoption needs review.");
    }
    const upload = await savePaperwork(
      pet.shelter_organization_id,
      named.row.activation_id,
      paperwork,
    );
    if (upload) {
      setBusy(false);
      return void onDone(`Guardian saved. ${upload}`);
    }
    const sent = await run(
      byEmail ? "send_adoption_activation" : "issue_adoption_signup_code",
      { p_activation_id: named.row.activation_id },
    );
    setBusy(false);
    await onDone(
      sent.error
        ? `Guardian saved. ${sent.error}`
        : byEmail
          ? "Guardian saved. The invitation is on its way."
          : "Guardian saved. Their sign-up code is ready.",
    );
  }

  return (
    <form className="adoptionForm" onSubmit={submit} noValidate>
      {(pet.invite_status === "declined" ||
        pet.invite_status === "expired") && (
        <p className="petSteps__text">
          The last invitation{" "}
          {pet.invite_status === "declined" ? "was declined" : "expired"}. Name
          a Guardian to try again.
        </p>
      )}
      <fieldset>
        <legend className="workspaceHidden">Guardian</legend>
        <Field label="Guardian’s name">
          <input
            required
            autoComplete="off"
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Guardian’s email"
          help="Your shelter's staff and ShelterPawtners administrators can see it until the pet is adopted."
        >
          <input
            type="email"
            required
            autoComplete="off"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Adoption date">
          <input
            type="date"
            required
            max={today()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field
          label="Adoption paperwork"
          help="PDF, JPEG or PNG, up to 10 MB. Your shelter’s staff and ShelterPawtners administrators can open it."
        >
          <input
            type="file"
            required
            accept={evidenceAccept}
            onChange={(e) => setPaperwork(e.target.files?.[0] ?? null)}
          />
        </Field>
      </fieldset>
      <label className="adoptionForm__consent">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>The Guardian asked for an invitation to add their pet.</span>
      </label>
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
      <div className="adoptionForm__actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save and get sign-up code"}
        </Button>
        {emailInvitesEnabled ? (
          <Button
            type="submit"
            variant="secondary"
            data-send="email"
            disabled={busy}
          >
            Save and email invitation
          </Button>
        ) : (
          <p className="adoptionForm__note">
            Email invitations aren’t on yet. Give the Guardian their code in
            person.
          </p>
        )}
      </div>
    </form>
  );
}

function Waiting({
  pet,
  shelterName,
  onDone,
}: {
  pet: ShelterPet;
  shelterName: string;
  onDone: Done;
}) {
  const [qr, setQr] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [email, setEmail] = useState(pet.adopter_email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Codes and invitations need the paperwork first.
  const [ready, setReady] = useState(false);
  const codeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (qr) codeRef.current?.focus();
  }, [qr]);
  const id = pet.activation_id!;
  const status = pet.invite_status;
  // A conflicting adoption can only be withdrawn and named again.
  const review = status === "needs_review";

  async function act(name: string, args: object, done: string) {
    if (busy) return false;
    setBusy(true);
    setError("");
    const result = await run<Code>(name, { p_activation_id: id, ...args });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return false;
    }
    await onDone(
      result.row?.status === "expired"
        ? "This invitation’s window has closed."
        : done,
    );
    return result.row?.status !== "expired";
  }

  return (
    <div className="petSteps__waiting">
      {status && (
        <p className="petSteps__text">
          Invitation:{" "}
          <Badge tone={inviteStatus[status][1]}>
            {inviteStatus[status][0]}
          </Badge>
        </p>
      )}
      {review && (
        <p className="petSteps__text">
          This adoption clashes with a record we already have. Withdraw it,
          check the pet’s details, then name the Guardian again.
        </p>
      )}
      <Facts
        items={[
          ["Guardian", pet.adopter_name],
          ["Email", pet.adopter_email],
          ["Adoption date", pet.adoption_date && day(pet.adoption_date)],
        ]}
      />
      <AdoptionPaperwork
        shelterId={pet.shelter_organization_id}
        activationId={id}
        onReady={setReady}
      />
      {qr && pet.signup_code && (
        <div ref={codeRef} tabIndex={-1} className="adoptedPet__panel">
          <SignupCodeCard
            code={pet.signup_code}
            petName={pet.pet_name}
            shelterName={shelterName}
            expiresAt={pet.expires_at}
          />
        </div>
      )}
      {!review && (
        <div className="adoptedPet__actions">
          {pet.signup_code && (
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={qr}
              onClick={() => setQr(!qr)}
            >
              {qr ? "Hide QR code" : "Show QR code"}
            </Button>
          )}
          {ready && pet.can_issue_code && (
            <Button
              variant={pet.signup_code ? "ghost" : "primary"}
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (
                  await act(
                    "issue_adoption_signup_code",
                    {},
                    "Sign-up code ready.",
                  )
                )
                  setQr(true);
              }}
            >
              {pet.signup_code ? "Replace code" : "Get sign-up code"}
            </Button>
          )}
          {ready && emailInvitesEnabled && pet.can_send && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() =>
                void act(
                  "send_adoption_activation",
                  {},
                  "The invitation is on its way.",
                )
              }
            >
              {status === "email_failed" ? "Try email again" : "Send invite"}
            </Button>
          )}
          {ready && emailInvitesEnabled && pet.can_remind && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() =>
                void act(
                  "send_adoption_activation",
                  {},
                  "The reminder is on its way.",
                )
              }
            >
              Send one reminder
            </Button>
          )}
          {pet.can_correct_email && !correcting && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCorrecting(true)}
            >
              Correct email
            </Button>
          )}
        </div>
      )}
      {correcting && (
        <form
          className="reasonedForm"
          noValidate
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await act(
                "correct_adoption_adopter",
                { p_adopter_email: email },
                "Email saved. Earlier codes and links no longer work.",
              )
            )
              setCorrecting(false);
          }}
        >
          <Field
            label="Guardian’s correct email"
            help="A new email ends every code and link already given out."
          >
            <input
              type="email"
              autoFocus
              autoComplete="off"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <div className="adoptionForm__actions">
            <Button type="submit" variant="save" size="sm" disabled={busy}>
              Save email
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCorrecting(false)}
            >
              Go back
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
      {(pet.can_withdraw_invite || review) && (
        <ReasonedActions
          subject={`${pet.pet_name}’s invitation`}
          choices={[
            {
              id: "withdraw",
              label: "Withdraw invitation",
              title: `Withdraw ${pet.pet_name}’s invitation`,
              effect: `Its code and link stop working. ${pet.pet_name} stays with your shelter.`,
              variant: "cancel",
              run: async (reason) => {
                const { error } = await run("withdraw_adoption_activation", {
                  p_activation_id: id,
                  p_reason: reason,
                });
                return { error: error ? { message: error } : null };
              },
              done: "Invitation withdrawn.",
            },
          ]}
          reasonLabel="Why withdraw it?"
          minReason={1}
          reasonMissing="Add a short reason."
          backLabel="Keep it"
          onDone={(message) => void onDone(message)}
        />
      )}
    </div>
  );
}
