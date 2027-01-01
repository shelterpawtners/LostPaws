// The same helpdesk as a Supabase Edge Function. Proof only: run with
// edge/try-locally.sh, which copies it under supabase/functions for the test.
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { buildDesk } from "./desk.ts";

declare const Deno: any;
const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const auth = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
  auth: { persistSession: false },
}).auth;
const desk = buildDesk({
  pool: new pg.Pool({ connectionString: env("HELPDESK_DATABASE_URL"), max: 2 }),
  getUser: async (token) => (await auth.getUser(token)).data.user,
  // Proof only: mail goes to the local test server's outbox, never out.
  send: async (mail) =>
    void (await fetch("http://127.0.0.1:4180/__outbox", {
      method: "POST",
      body: JSON.stringify(mail),
    })),
  ai: { provider: "stand-in" },
  siteUrl: "http://127.0.0.1:4180",
  inboundSecret: env("HELPDESK_INBOUND_SECRET"),
  jobsSecret: env("HELPDESK_JOBS_SECRET"),
  replyDomain: "support.example.test",
  basePath: "/helpdesk-proof",
  dnsResolver: Deno.env.get("HELPDESK_TEST_DKIM_PUBLIC")
    ? async (name: string) => {
        if (name === "proof._domainkey.example.test")
          return [
            [`v=DKIM1; k=rsa; p=${Deno.env.get("HELPDESK_TEST_DKIM_PUBLIC")}`],
          ];
        throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
      }
    : undefined,
});

Deno.serve((request: Request) => desk.handler(request));
