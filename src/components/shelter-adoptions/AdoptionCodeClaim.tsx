import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Card, Field, PageHeader } from "../../design/ui";
import {
  adoptionClaimPath,
  codeFromHash,
  formatSignupCode,
  normalizeSignupCode,
  reportCardRows,
  type ReportCard,
} from "../../lib/adopted-out";
import { forgetSignupCode, keptSignupCode } from "../../lib/adoption-invite";
import { guardianJoinPath } from "../../lib/sign-in-return";
import { supabase } from "../../lib/supabase";
import "./shelter-adoptions.css";

type Preview = {
  availability: "open" | "expired" | "closed";
  shelter_name: string;
  pet_name: string;
  species: string;
  breed: string | null;
  adoption_date: string;
  report_card: ReportCard | null;
};

/** Adopter enters or scans the shelter's one-time code (W-052). Signed in. */
export function AdoptionCodeClaim({ signedIn }: { signedIn: boolean }) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [code, setCode] = useState(
    () => codeFromHash(hash) || keptSignupCode(),
  );
  const [preview, setPreview] = useState<Preview | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [declining, setDeclining] = useState(false);
  const [declined, setDeclined] = useState(false);

  async function look(value: string) {
    const normal = normalizeSignupCode(value);
    if (!normal) {
      setPreview(undefined);
      setError("A sign-up code has 10 letters and numbers, like ABCDE-12345.");
      return;
    }
    if (!supabase) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("preview_adoption_signup_code", {
      p_code: normal,
    });
    setBusy(false);
    const row = (data?.[0] ?? null) as Preview | null;
    if (error) return setError("We couldn’t check that code. Try again.");
    if (!row) {
      setPreview(null);
      return setError(
        "We don’t recognize that code. Check it with your shelter.",
      );
    }
    setPreview(row);
    if (row.availability !== "open") forgetSignupCode();
    if (row.availability === "expired")
      setError("This code has expired. Ask your shelter for a new one.");
    else if (row.availability === "closed")
      setError("This code has already been used or replaced.");
  }

  useEffect(() => {
    if (code && signedIn) void look(code);
    // Run once for a scanned QR.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function accept() {
    const normal = normalizeSignupCode(code);
    if (!supabase || !normal) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("accept_adoption_signup_code", {
      p_code: normal,
    });
    setBusy(false);
    const row = data?.[0] as
      | {
          result: string;
          pet_id: string | null;
          conflict_reason: string | null;
        }
      | undefined;
    if (error?.hint === "paperwork_needed")
      return setError(
        "The shelter still has to add the adoption paperwork. Ask them, then enter your code again.",
      );
    if (error || !row)
      return setError("That didn’t work. Check your connection and try again.");
    if (
      (row.result === "accepted" || row.result === "already_accepted") &&
      row.pet_id
    ) {
      forgetSignupCode();
      return navigate(`/pets/${row.pet_id}/book`, {
        replace: true,
        state: { adoptionConfirmed: true },
      });
    }
    if (row.result === "conflict")
      return setError(
        "This pet is already linked to another account. Your shelter will sort it out with us.",
      );
    if (row.result === "expired")
      return setError("This code has expired. Ask your shelter for a new one.");
    setError("This code can’t be used any more. Ask your shelter for help.");
  }

  async function decline() {
    const normal = normalizeSignupCode(code);
    if (!supabase || !normal || busy) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("decline_adoption_signup_code", {
      p_code: normal,
    });
    setBusy(false);
    if (error)
      return setError("That didn’t work. Check your connection and try again.");
    forgetSignupCode();
    setPreview(undefined);
    setDeclining(false);
    if (data?.[0]?.result === "declined") return setDeclined(true);
    setError("This code has already been used or replaced.");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void look(code);
  }

  if (!signedIn) {
    const normal = normalizeSignupCode(code);
    const signInPath = `/login?next=${encodeURIComponent(adoptionClaimPath)}`;
    const back = normal
      ? `${signInPath}#code=${formatSignupCode(normal)}`
      : signInPath;
    return (
      <div className="adoptionClaim">
        <PageHeader
          title="Add your adopted pet"
          lead="Sign in to use your shelter’s sign-up code. New to ShelterPawtners? Join free and we’ll bring you back here."
        />
        <div className="adoptionForm__actions">
          <Button to={back}>Sign in to add your pet</Button>
          <Button
            variant="secondary"
            to={guardianJoinPath(
              normal
                ? `${adoptionClaimPath}#code=${formatSignupCode(normal)}`
                : adoptionClaimPath,
            )}
          >
            Join free
          </Button>
        </div>
      </div>
    );
  }

  if (declined)
    return (
      <div className="adoptionClaim" role="status">
        <PageHeader
          title="Thanks for letting us know"
          lead="Nothing was added to your account, and your shelter will see that this wasn’t your pet."
        />
        <div className="adoptionForm__actions">
          <Button to="/dashboard">Go to your dashboard</Button>
        </div>
      </div>
    );

  const card = preview?.report_card ? reportCardRows(preview.report_card) : [];
  const open = preview?.availability === "open";

  return (
    <div className="adoptionClaim">
      <PageHeader
        title="Add your adopted pet"
        lead="Enter the sign-up code from your shelter. Your pet joins with a confirmed adoption, so ShelterCARD offers are ready to use."
      />
      <form className="adoptionClaim__form" onSubmit={submit} noValidate>
        <Field
          label="Sign-up code"
          help="10 letters and numbers, like ABCDE-12345."
        >
          <input
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={16}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setPreview(undefined);
              setDeclining(false);
            }}
          />
        </Field>
        {!open && (
          <Button type="submit" disabled={busy}>
            {busy ? "Checking…" : "Check code"}
          </Button>
        )}
      </form>
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
      {open && preview && (
        <Card
          as="section"
          aria-labelledby="claim-pet-title"
          className="adoptionClaim__pet"
        >
          <h2 id="claim-pet-title">{preview.pet_name}</h2>
          <p>
            Adopted from {preview.shelter_name} on{" "}
            {new Date(`${preview.adoption_date}T12:00:00`).toLocaleDateString()}
            {preview.breed ? ` · ${preview.breed}` : ""}
          </p>
          {card.length > 0 && (
            <dl className="adoptionClaim__card">
              {card.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {declining ? (
            <div role="group" aria-labelledby="code-decline-title">
              <h3 id="code-decline-title">Decline this adoption?</h3>
              <p>
                The code stops working, and your shelter will see that you
                declined.
              </p>
              <div className="adoptionForm__actions">
                <Button onClick={() => void decline()} disabled={busy}>
                  Yes, this isn’t my pet
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setDeclining(false)}
                  disabled={busy}
                >
                  Go back
                </Button>
              </div>
            </div>
          ) : (
            <div className="adoptionForm__actions">
              <Button onClick={() => void accept()} disabled={busy}>
                {busy ? "Adding…" : `Add ${preview.pet_name} to my account`}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setDeclining(true)}
                disabled={busy}
              >
                This isn’t my pet
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
