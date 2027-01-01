// The app keeps its Supabase session in localStorage; the helpdesk screens send
// cookies. This copies the access token into a cookie that is only ever sent to
// the helpdesk, on this site, and clears it on sign-out.
import type { SupabaseClient } from "@supabase/supabase-js";

const NAME = "sp_support_session";

export function bridgeSession(
  supabase: SupabaseClient,
  path = "/api/helpdesk",
) {
  const write = (token: string, maxAge: number) => {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${NAME}=${token}; Path=${path}; Max-Age=${maxAge}; SameSite=Strict${secure}`;
  };
  const apply = (
    session: { access_token: string; expires_at?: number } | null,
  ) =>
    session
      ? write(
          session.access_token,
          Math.max(
            0,
            (session.expires_at ?? 0) - Math.floor(Date.now() / 1000),
          ),
        )
      : write("", 0);
  // Fires on load with the stored session, on sign-in, on refresh and on sign-out.
  return supabase.auth.onAuthStateChange((_event, session) => apply(session));
}
