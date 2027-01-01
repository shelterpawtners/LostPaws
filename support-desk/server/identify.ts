// Who is calling: the app's own Supabase session, sent as a same-origin cookie
// (see web/session-bridge.ts) or a bearer header. The token is checked with
// Supabase Auth on every request, so a signed-out or forged token is refused.
export const SESSION_COOKIE = "sp_support_session";

export type AuthUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  app_metadata?: Record<string, unknown>;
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

export function makeIdentify(
  getUser: (token: string) => Promise<AuthUser | null>,
) {
  return async (request: Request) => {
    const token = tokenFrom(request);
    if (!token) return null;
    const user = await getUser(token);
    if (!user?.email) return null;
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
