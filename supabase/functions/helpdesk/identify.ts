// Who is calling: the app's own Supabase session, sent as a same-origin cookie
// (see web/session-bridge.ts) or a bearer header. The token is checked with
// Supabase Auth on every request, so a signed-out or forged token is refused.
export const SESSION_COOKIE = "sp_support_session";

export type AuthUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  app_metadata?: Record<string, unknown>;
  factors?: Array<{ status: string }> | null;
  user_metadata?: Record<string, unknown>;
};

export function tokenFrom(request: Request): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === SESSION_COOKIE) return value.join("=") || null;
  }
  return null;
}

/** An account with two-step sign-in counts only once the second step is done. */
export function secondStepDone(token: string, user: AuthUser): boolean {
  if (!user.factors?.some((factor) => factor.status === "verified"))
    return true;
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).aal === "aal2";
  } catch {
    return false;
  }
}

export function makeIdentify(
  getUser: (token: string) => Promise<AuthUser | null>,
) {
  return async (request: Request) => {
    const token = tokenFrom(request);
    if (!token) return null;
    const user = await getUser(token);
    if (!user?.email || !secondStepDone(token, user)) return null;
    return {
      user: {
        id: user.id,
        email: user.email,
        // Requires "Confirm email" to be on in Supabase Auth.
        emailVerified: Boolean(user.email_confirmed_at),
        name: String(user.user_metadata?.full_name ?? user.email.split("@")[0]),
      },
      orgs: [],
      // app_metadata is written only by the service role, never by the user.
      isAgent: user.app_metadata?.support_agent === true,
    };
  };
}
