// Test screens only. /index.html is a member with the widget; /desk.html is the
// agent inbox.
import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { createClient, type Session } from "@supabase/supabase-js";
import { HelpdeskWidget } from "better-helpdesk/widget";
import { HelpdeskAdmin } from "better-helpdesk/admin";
import { bridgeSession } from "./session-bridge.ts";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);
bridgeSession(supabase);

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, next) =>
      setSession(next),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setError(error?.message ?? "");
  }

  if (!session) {
    return (
      <form onSubmit={signIn}>
        <h1>Support desk test sign-in</h1>
        <p>
          <label>
            Email <input name="email" type="email" required />
          </label>
        </p>
        <p>
          <label>
            Password <input name="password" type="password" required />
          </label>
        </p>
        <p role="alert">{error}</p>
        <button type="submit">Sign in</button>
      </form>
    );
  }
  const desk = location.pathname.endsWith("desk.html");
  return (
    <>
      <p>
        Signed in as {session.user.email}.{" "}
        <button onClick={() => supabase.auth.signOut()}>Sign out</button>
      </p>
      {desk ? (
        <HelpdeskAdmin basePath="/desk.html" locale="en" />
      ) : (
        <>
          <h1>Member test page</h1>
          <HelpdeskWidget inbox="support" locale="en" label="Help" />
        </>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
