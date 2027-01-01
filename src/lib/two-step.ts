import type { Session, SupabaseClient } from "@supabase/supabase-js";

/** `aal2` once this session has passed the authenticator code. */
function assuranceLevel(token: string) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).aal as string | undefined;
  } catch {
    return undefined;
  }
}

export const verifiedApps = (session: Session | null) =>
  (session?.user.factors ?? []).filter(
    (factor) => factor.status === "verified" && factor.factor_type === "totp",
  );

/** The account has an authenticator app and this session has not used it yet. */
export const needsCode = (session: Session | null) =>
  !!session &&
  verifiedApps(session).length > 0 &&
  assuranceLevel(session.access_token) !== "aal2";

/** People type codes as "123 456". */
export const cleanCode = (value: FormDataEntryValue | null) =>
  String(value ?? "").replace(/\D/g, "");

type Problem = { code?: string; status?: number };

export function codeProblem(error: Problem) {
  if (error.code === "mfa_verification_failed")
    return "That code isn't right. Wait for a new one in your app and try again.";
  if (error.status === 429 || error.code === "over_request_rate_limit")
    return "Too many tries. Please wait a few minutes and try again.";
  return "We couldn't check that code. Please try again.";
}

/**
 * Checks a code against every app on the account, so a person with two phones
 * is not asked which one they are holding.
 */
export async function passCode(
  client: Pick<SupabaseClient, "auth">,
  factorIds: string[],
  code: string,
): Promise<string | null> {
  if (code.length !== 6) return "Enter the 6 digits shown in your app.";
  let problem = codeProblem({});
  for (const factorId of factorIds) {
    const { error } = await client.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });
    if (!error) return null;
    problem = codeProblem(error);
    if (error.code !== "mfa_verification_failed") break;
  }
  return problem;
}
