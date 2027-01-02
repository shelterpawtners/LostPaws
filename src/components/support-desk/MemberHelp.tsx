import { HelpdeskWidget } from "better-helpdesk/widget";
import { useEffect, useState } from "react";
import { startSessionBridge } from "../../lib/support-desk";
import { adminSupabase } from "../../lib/supabase";
import "./support-desk.css";

/** The help button and panel for a signed-in member. */
export default function MemberHelp() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!adminSupabase) return;
    void startSessionBridge(adminSupabase).then(() => setReady(true));
  }, []);
  return ready ? (
    <HelpdeskWidget inbox="support" locale="en" label="Help" />
  ) : null;
}
