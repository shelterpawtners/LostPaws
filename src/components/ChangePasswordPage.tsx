import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { Button } from "../design/ui";
import {
  changePassword,
  mayHaveNoPassword,
  minPasswordLength,
} from "../lib/change-password";
import { useBotCheck } from "../lib/bot-check";
import { createPasswordCheckClient, supabase } from "../lib/supabase";
import { FormStatus } from "./FormStatus";
import { PasswordField } from "./PasswordField";

/** Password change for every signed-in account, whatever its role. */
export function ChangePasswordPage({ session }: { session: Session }) {
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [saving, setSaving] = useState(false);
  const { botCheckRef, getBotToken } = useBotCheck("change-password");
  const email = session.user.email ?? "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const checker = createPasswordCheckClient();
    if (!supabase || !checker) {
      setStatus("Development connection is unavailable.");
      setIsError(true);
      return;
    }
    setSaving(true);
    setStatus("");
    setIsError(false);
    const result = await changePassword({
      client: supabase,
      checker,
      email,
      current: String(data.get("current")),
      next: String(data.get("password")),
      captchaToken: await getBotToken(),
    });
    setSaving(false);
    setStatus(result.message);
    setIsError(!result.ok);
    if (result.ok) form.reset();
  }

  return (
    <section className="section shell formPage">
      <form className="panel" onSubmit={submit}>
        <span className="eyebrow">Your account</span>
        <h1>Change your password</h1>
        {mayHaveNoPassword(session.user) && (
          <p>
            You sign in with Google or Facebook, so you may not have a password
            yet. Use the email link below to set one.
          </p>
        )}
        {/* Lets a password manager update the right saved login. */}
        <input
          type="email"
          name="username"
          autoComplete="username"
          value={email}
          readOnly
          hidden
        />
        <PasswordField
          label="Current password"
          name="current"
          required
          autoComplete="current-password"
          enterKeyHint="next"
        />
        <PasswordField
          label={`New password (at least ${minPasswordLength} characters)`}
          name="password"
          required
          minLength={minPasswordLength}
          autoComplete="new-password"
          enterKeyHint="go"
        />
        <div ref={botCheckRef} />
        <Button type="submit" block disabled={saving}>
          {saving ? "Changing…" : "Change password"}
        </Button>
        <FormStatus message={status} isError={isError} />
        <Link to="/forgot-password">Email me a link instead</Link>
      </form>
    </section>
  );
}
