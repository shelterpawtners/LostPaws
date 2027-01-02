import { HelpdeskAdmin } from "better-helpdesk/admin";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { startSessionBridge, supportDeskPath } from "../../lib/support-desk";
import { adminSupabase } from "../../lib/supabase";
import "./support-desk.css";

/** The support inbox. The server decides who may read it; this only shows it. */
export default function AgentInbox() {
  const location = useLocation();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!adminSupabase) return;
    void startSessionBridge(adminSupabase).then(() => setReady(true));
  }, []);
  if (!ready) return null;
  return (
    <div className="supportDesk">
      <HelpdeskAdmin
        basePath={supportDeskPath}
        locale="en"
        location={location}
        onNavigate={(href) => navigate(href)}
      />
    </div>
  );
}
