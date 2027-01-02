import { botCheckMessage } from "./bot-check";

type AuthProblem = { code?: string; status?: number; message?: string };

/** Supabase waits this long before it emails the same address again. */
export const emailWaitSeconds = 60;

/**
 * Supabase refuses a second email to one address for a minute and says only
 * "you can only request this after 22 seconds". It means an email just went out.
 */
export function secondsUntilNextEmail(error: AuthProblem | null) {
  const seconds = error?.message?.match(
    /only request this after (\d+) seconds?/,
  )?.[1];
  return seconds === undefined ? undefined : Number(seconds);
}

/**
 * Auth answers a sign-up for an address that already has an account with a
 * stand-in user that has no sign-in method, and sends no email.
 */
export function accountAlreadyExists(
  data: {
    user: { identities?: unknown[] } | null;
    session: unknown;
  },
  error: AuthProblem | null,
) {
  if (error) return error.code === "user_already_exists";
  return !data.session && data.user?.identities?.length === 0;
}

export const passwordMismatch = "The two passwords don't match.";

export const passwordRule =
  "Use at least 8 characters, with a capital letter, a lowercase letter and a number.";

export function signupProblem(error: AuthProblem) {
  const refused = botCheckMessage(error);
  if (refused) return refused;
  // Our own sign-up check explains itself (private.check_new_signup).
  if (error.status === 422 && error.code === "unknown" && error.message)
    return error.message;
  if (error.code === "weak_password") {
    // Supabase also refuses passwords found in known leaks.
    return /character/i.test(error.message ?? "")
      ? passwordRule
      : "That password is too easy to guess. Choose a different one.";
  }
  if (error.status === 429)
    return "We can't send more emails right now. Please try again in an hour.";
  if (error.code === "email_address_invalid")
    return "That email address doesn't look right. Check it and try again.";
  return "We couldn't create your account. Please try again.";
}
