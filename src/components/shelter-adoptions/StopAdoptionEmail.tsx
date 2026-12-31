import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, PageHeader } from "../../design/ui";
import { inviteTokenFromLink } from "../../lib/adoption-invite";
import { supabase } from "../../lib/supabase";
import "./shelter-adoptions.css";

/**
 * The "stop emailing me" link in a shelter's invitation email. No sign-in. It
 * takes a tap, because mail scanners open links on their own.
 */
export function StopAdoptionEmail() {
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => inviteTokenFromLink(hash));
  const [state, setState] = useState<"ask" | "busy" | "done" | "gone">(
    token ? "ask" : "gone",
  );
  const [error, setError] = useState("");
  const heading = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hash) navigate(pathname, { replace: true });
  }, [hash, pathname, navigate]);

  async function stop() {
    if (!supabase || !token || state === "busy") return;
    setState("busy");
    setError("");
    const { data, error } = await supabase.rpc(
      "stop_adoption_invitation_email",
      { p_token: token },
    );
    if (error) {
      setState("ask");
      return setError("That didn’t work. Check your connection and try again.");
    }
    setState(data === "stopped" ? "done" : "gone");
    heading.current?.focus();
  }

  const copy = {
    ask: {
      title: "Stop adoption emails?",
      lead: "We won’t email this address about adoptions again, from any shelter.",
    },
    done: {
      title: "You’re off the list",
      lead: "We won’t send adoption emails to this address again. You can close this page.",
    },
    gone: {
      title: "This link doesn’t work",
      lead: "Open the link in the newest email, or write to contact@shelterpawtners.com and we’ll stop the emails for you.",
    },
  }[state === "busy" ? "ask" : state];

  return (
    <>
      <div ref={heading} tabIndex={-1}>
        <PageHeader title={copy.title} lead={copy.lead} />
      </div>
      {error && <p role="alert">{error}</p>}
      {(state === "ask" || state === "busy") && (
        <div className="adoptionForm__actions">
          <Button aria-disabled={state === "busy"} onClick={() => void stop()}>
            {state === "busy" ? "Stopping…" : "Stop emailing me"}
          </Button>
        </div>
      )}
    </>
  );
}
