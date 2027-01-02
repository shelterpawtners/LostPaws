import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MailCheck } from "lucide-react";
import { Button } from "../design/ui";
import { useBotCheck } from "../lib/bot-check";
import {
  emailWaitSeconds,
  secondsUntilNextEmail,
  signupProblem,
} from "../lib/signup-messages";
import { FormStatus } from "./FormStatus";

/**
 * Takes the place of the sign-up form once the confirmation email is on its
 * way, so nobody presses "Create account" again and meets a wait message.
 */
export function CheckEmail({
  client,
  email,
  redirectTo,
  next,
  wait,
  onChangeEmail,
}: {
  client: SupabaseClient;
  email: string;
  redirectTo: string;
  /** What the link in the email does. */
  next: string;
  /** Seconds until another email is allowed. */
  wait: number;
  onChangeEmail: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [readyAt, setReadyAt] = useState(() => Date.now() + wait * 1000);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const { botCheckRef, getBotToken } = useBotCheck("signup-resend");
  const left = Math.max(0, Math.ceil((readyAt - now) / 1000));

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  function waitFor(seconds: number) {
    setNow(Date.now());
    setReadyAt(Date.now() + seconds * 1000);
  }

  async function sendAgain() {
    if (busy || left) return;
    setBusy(true);
    setStatus("");
    const captchaToken = await getBotToken();
    const { error } = await client.auth.resend({
      type: "signup",
      email,
      options: { captchaToken, emailRedirectTo: redirectTo },
    });
    setBusy(false);
    const seconds = secondsUntilNextEmail(error);
    if (error && seconds === undefined) {
      setStatusIsError(true);
      return setStatus(
        error.status === 429 || error.code === "captcha_failed"
          ? signupProblem(error)
          : "The email could not be sent. Please try again.",
      );
    }
    waitFor(seconds ?? emailWaitSeconds);
    setStatusIsError(false);
    setStatus("Sent. Open the newest email from us.");
  }

  return (
    <section className="checkEmail" aria-labelledby="check-email-title">
      <MailCheck aria-hidden="true" />
      <h2 id="check-email-title" ref={heading} tabIndex={-1}>
        Check your email
      </h2>
      <p>
        We sent a link to <strong>{email}</strong>. {next} The link works for 30
        minutes.
      </p>
      <p>Nothing there after a minute or two? Look in your spam folder.</p>
      <div ref={botCheckRef} />
      <Button
        type="button"
        variant="secondary"
        block
        disabled={busy || left > 0}
        onClick={() => void sendAgain()}
      >
        {busy
          ? "Sending…"
          : left
            ? `Send it again in ${left} seconds`
            : "Send it again"}
      </Button>
      <FormStatus message={status} isError={statusIsError} />
      <Button type="button" variant="ghost" block onClick={onChangeEmail}>
        Use a different email
      </Button>
      <p>
        Already have an account with this email? No new link will arrive.{" "}
        <Link to="/login">Sign in</Link> or{" "}
        <Link to="/forgot-password">reset your password</Link>.
      </p>
    </section>
  );
}
