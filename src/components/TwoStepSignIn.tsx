import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Factor, Session } from "@supabase/supabase-js";
import { Button, Field } from "../design/ui";
import { supabase } from "../lib/supabase";
import { cleanCode, passCode, verifiedApps } from "../lib/two-step";
import { FormStatus } from "./FormStatus";
import "./two-step.css";

const supportEmail = "contact@shelterpawtners.com";

function CodeField({ label }: { label: string }) {
  return (
    <Field label={label}>
      <input
        className="twoStepCode"
        name="code"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        enterKeyHint="go"
        maxLength={7}
      />
    </Field>
  );
}

/** Shown in place of every page until this session has passed the code. */
export function TwoStepGate({
  session,
  onSignOut,
}: {
  session: Session;
  onSignOut: () => void;
}) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !supabase) return;
    const form = event.currentTarget;
    setBusy(true);
    setProblem("");
    const failed = await passCode(
      supabase,
      verifiedApps(session).map((factor) => factor.id),
      cleanCode(new FormData(form).get("code")),
    );
    setBusy(false);
    // On success the session itself changes, and the page opens.
    if (failed) {
      setProblem(failed);
      form.reset();
    }
  }

  return (
    <section className="section shell formPage">
      <form className="panel" onSubmit={submit}>
        <h1>Enter your sign-in code</h1>
        <p>
          Open the authenticator app on your phone and type the 6 digits shown
          for ShelterPawtners.
        </p>
        <CodeField label="6-digit code" />
        <Button type="submit" block aria-disabled={busy}>
          {busy ? "Checking…" : "Continue"}
        </Button>
        <FormStatus message={problem} isError />
        <p>
          Lost your phone? Email{" "}
          <a href={`mailto:${supportEmail}`}>{supportEmail}</a> from the address
          on this account.
        </p>
        <Button type="button" variant="secondary" block onClick={onSignOut}>
          Sign out
        </Button>
      </form>
    </section>
  );
}

const added = (factor: Factor) =>
  new Date(factor.created_at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

type Setup = { id: string; qr: string; secret: string };

/** Set up, add or remove an authenticator app. */
export function TwoStepPage() {
  const [apps, setApps] = useState<Factor[]>();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", isError: false });
  const say = (text: string, isError = false) => setStatus({ text, isError });

  const load = useCallback(async () => {
    const { data, error } = await supabase!.auth.mfa.listFactors();
    if (error) {
      say("We couldn't load your sign-in settings. Please try again.", true);
      return null;
    }
    setApps(data.totp);
    return data.all;
  }, []);
  useEffect(() => {
    if (supabase) void load();
  }, [load]);

  async function start() {
    if (busy) return;
    setBusy(true);
    say("");
    // A setup that was closed halfway is cleared first.
    for (const factor of (await load()) ?? [])
      if (factor.status === "unverified")
        await supabase!.auth.mfa.unenroll({ factorId: factor.id });
    const { data, error } = await supabase!.auth.mfa.enroll({
      factorType: "totp",
      issuer: "ShelterPawtners",
      friendlyName: `App ${new Date().toISOString()}`,
    });
    setBusy(false);
    if (error)
      return say("We couldn't start the setup. Please try again.", true);
    setSetup({
      id: data.id,
      qr: data.totp.qr_code,
      secret: data.totp.secret,
    });
  }

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !setup) return;
    const form = event.currentTarget;
    setBusy(true);
    say("");
    const problem = await passCode(
      supabase!,
      [setup.id],
      cleanCode(new FormData(form).get("code")),
    );
    if (problem) {
      setBusy(false);
      form.reset();
      return say(problem, true);
    }
    setSetup(null);
    await load();
    setBusy(false);
    say("Two-step sign-in is on. Your other devices are signed out.");
  }

  async function cancel() {
    const id = setup?.id;
    setSetup(null);
    say("");
    if (id) await supabase!.auth.mfa.unenroll({ factorId: id });
  }

  async function remove(factorId: string) {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase!.auth.mfa.unenroll({ factorId });
    if (!error) await supabase!.auth.refreshSession();
    setRemoving(null);
    const left = await load();
    setBusy(false);
    if (error)
      return say("We couldn't remove that app. Please try again.", true);
    say(
      left?.some((factor) => factor.status === "verified")
        ? "That app is removed."
        : "Two-step sign-in is off.",
    );
  }

  return (
    <section className="section shell formPage">
      <div className="panel twoStep">
        <h1>Two-step sign-in</h1>
        <p>
          After your password, you enter a 6-digit code from an app on your
          phone. Someone who learns your password still needs that code. We
          recommend it for administrators, shelters and businesses.
        </p>
        {!apps && !status.text && <p role="status">Loading…</p>}

        {apps && !setup && (
          <>
            {apps.length > 0 && (
              <ul className="twoStepApps">
                {apps.map((app) => (
                  <li key={app.id}>
                    <span>Authenticator app, added {added(app)}</span>
                    {removing === app.id ? (
                      <span className="twoStepChoice">
                        <Button
                          size="sm"
                          variant="cancel"
                          aria-disabled={busy}
                          onClick={() => void remove(app.id)}
                        >
                          Yes, remove it
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setRemoving(null)}
                        >
                          Keep it
                        </Button>
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Remove the app added ${added(app)}`}
                        onClick={() => setRemoving(app.id)}
                      >
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {apps.length === 1 && (
              <p>
                Add a second phone or tablet if you have one. It is the easiest
                way back in if you lose this one.
              </p>
            )}
            <Button
              block
              variant={apps.length > 0 ? "secondary" : "primary"}
              aria-disabled={busy}
              onClick={() => void start()}
            >
              {apps.length > 0 ? "Add another app" : "Set up two-step sign-in"}
            </Button>
          </>
        )}

        {setup && (
          <form onSubmit={finish}>
            <ol className="twoStepSteps">
              <li>
                Install an authenticator app if you don't have one. Google
                Authenticator, Microsoft Authenticator and Apple Passwords all
                work and are free.
              </li>
              <li>
                In the app, add an account and scan this code.
                <img
                  className="twoStepQr"
                  src={setup.qr}
                  width={200}
                  height={200}
                  alt="QR code for your authenticator app"
                />
                <span className="twoStepKey">
                  Can't scan it? Type this key into the app:{" "}
                  <code>{setup.secret.replace(/(.{4})(?=.)/g, "$1 ")}</code>
                </span>
              </li>
              <li>Type the 6 digits the app shows.</li>
            </ol>
            <CodeField label="6-digit code" />
            <Button type="submit" block aria-disabled={busy}>
              {busy ? "Checking…" : "Turn on two-step sign-in"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              block
              onClick={() => void cancel()}
            >
              Cancel
            </Button>
          </form>
        )}
        <FormStatus message={status.text} isError={status.isError} />
      </div>
    </section>
  );
}
