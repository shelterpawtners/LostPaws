// The support desk (issue 895) is hidden until VITE_SUPPORT_DESK is "true" at build
// time. With it off, none of the desk's code is shipped.
import type { Session, SupabaseClient } from "@supabase/supabase-js";

export const supportDeskEnabled = import.meta.env.VITE_SUPPORT_DESK === "true";
export const supportDeskPath = "/admin/support-desk";

const COOKIE = "sp_support_session";

export const isSupportAgent = (session: Session | null) =>
  session?.user.app_metadata?.support_agent === true;

/** The cookie for a session, or the one that removes it. */
export function sessionCookie(
  session: Session | null,
  now: number,
  secure: boolean,
) {
  const seconds = session
    ? Math.max(0, (session.expires_at ?? 0) - Math.floor(now / 1000))
    : 0;
  return `${COOKIE}=${session?.access_token ?? ""}; Path=/api/helpdesk; Max-Age=${seconds}; SameSite=Strict${secure ? "; Secure" : ""}`;
}

let started: Promise<unknown> | null = null;

/**
 * The app keeps its session in localStorage; the desk's screens send cookies.
 * This copies the access token into a cookie that goes only to the desk, only
 * from this site. It starts once and keeps listening, so sign-out removes the
 * cookie whatever screen is open. Resolves once the cookie reflects the session.
 */
export function startSessionBridge(client: SupabaseClient) {
  if (!started) {
    const write = (session: Session | null) => {
      document.cookie = sessionCookie(
        session,
        Date.now(),
        location.protocol === "https:",
      );
    };
    client.auth.onAuthStateChange((_event, session) => write(session));
    started = client.auth.getSession().then(({ data }) => write(data.session));
  }
  return started;
}
