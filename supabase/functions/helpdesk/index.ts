// The support desk (Better Helpdesk) as an Edge Function. The site forwards
// /api/helpdesk/* here. Sign-in is checked per request, so verify_jwt is off.
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { buildDesk } from "./desk.ts";
import { prepare } from "./request.ts";
import { relayResend } from "./resend.ts";
import { settings } from "./settings.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};
declare const EdgeRuntime:
  { waitUntil(work: Promise<unknown>): void } | undefined;

const env = (name: string) => Deno.env.get(name);
const { databaseUrl, resend, ...config } = settings(env);
const auth = createClient(env("SUPABASE_URL")!, env("SUPABASE_ANON_KEY")!, {
  auth: { persistSession: false },
}).auth;
const desk = buildDesk({
  ...config,
  pool: new pg.Pool({ connectionString: databaseUrl, max: 2 }),
  // Hosted functions can finish work after answering. Elsewhere it is awaited.
  background:
    typeof EdgeRuntime !== "undefined" &&
    typeof EdgeRuntime.waitUntil === "function"
      ? (work) => EdgeRuntime!.waitUntil!(work)
      : undefined,
  getUser: async (token) => (await auth.getUser(token)).data.user,
});

// Incoming mail goes to the helpdesk from inside the function, unaltered.
const deliver = (raw: ArrayBuffer) =>
  desk.handler(
    new Request(`${config.siteUrl}/api/helpdesk/inbound/`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.inboundSecret}`,
        "content-type": "message/rfc822",
      },
      body: raw,
    }),
  );

Deno.serve(async (request) =>
  resend && /\/helpdesk\/resend\/?$/.test(new URL(request.url).pathname)
    ? relayResend(request, resend, deliver)
    : desk.handler(await prepare(request, config.siteUrl)),
);
