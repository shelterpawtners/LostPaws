import { HelpdeskConversations } from "better-helpdesk/widget";
import { useEffect, useState } from "react";
import { startSessionBridge } from "../../lib/support-desk";
import { adminSupabase } from "../../lib/supabase";

/** A member's requests and replies, inside the Support page. */
export default function DeskConversations() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!adminSupabase) return;
    void startSessionBridge(adminSupabase).then(() => setReady(true));
  }, []);
  return ready ? <HelpdeskConversations inbox="support" locale="en" /> : null;
}
