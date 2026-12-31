import type { SupabaseClient, User } from "@supabase/supabase-js";
import { botCheckMessage } from "./bot-check";

export const minPasswordLength = 8;

export type ChangePasswordResult = { ok: boolean; message: string };

const unavailable = "We couldn't change your password. Please try again.";

/** Someone who only ever signed in with Google or Facebook may have no password. */
export function mayHaveNoPassword(user: Pick<User, "app_metadata">) {
  const providers = user.app_metadata?.providers;
  return (
    Array.isArray(providers) &&
    providers.length > 0 &&
    !providers.includes("email")
  );
}

function checkFailure(code?: string, status?: number) {
  const refused = botCheckMessage({ code });
  if (refused) return refused;
  if (code === "invalid_credentials")
    return "That current password isn't right. Try again, or use the email link below.";
  if (status === 429 || code === "over_request_rate_limit")
    return "Too many tries. Please wait a few minutes and try again.";
  return unavailable;
}

function updateFailure(code?: string) {
  if (code === "same_password")
    return "That is already your password. Choose a different one.";
  if (code === "weak_password")
    return "That password is too easy to guess. Choose a longer one.";
  if (code === "reauthentication_needed")
    return "For your safety, use the email link below to change your password.";
  return unavailable;
}

/**
 * Checks the current password on a separate client, saves the new one on the
 * signed-in client, then ends every other session. The visitor stays signed in
 * here.
 */
export async function changePassword({
  client,
  checker,
  email,
  current,
  next,
  captchaToken,
}: {
  client: Pick<SupabaseClient, "auth">;
  checker: Pick<SupabaseClient, "auth">;
  email: string;
  current: string;
  next: string;
  captchaToken?: string;
}): Promise<ChangePasswordResult> {
  if (next.length < minPasswordLength)
    return {
      ok: false,
      message: `Use at least ${minPasswordLength} characters.`,
    };
  if (next === current)
    return { ok: false, message: updateFailure("same_password") };
  try {
    const check = await checker.auth.signInWithPassword({
      email,
      password: current,
      ...(captchaToken && { options: { captchaToken } }),
    });
    if (check.error)
      return {
        ok: false,
        message: checkFailure(check.error.code, check.error.status),
      };
    const { error } = await client.auth.updateUser({
      password: next,
      current_password: current,
    });
    if (error) {
      // Best effort: do not leave the checking session behind.
      await checker.auth.signOut({ scope: "local" }).catch(() => undefined);
      return { ok: false, message: updateFailure(error.code) };
    }
  } catch {
    return { ok: false, message: unavailable };
  }
  const others = await client.auth
    .signOut({ scope: "others" })
    .catch(() => ({ error: true }));
  return {
    ok: true,
    message: others.error
      ? "Password changed. We couldn't sign out your other devices, so sign out on them yourself."
      : "Password changed. Your other devices are signed out.",
  };
}
