// The support desk (Better Helpdesk) as an Edge Function. The site forwards
// /api/helpdesk/* here. Sign-in is checked per request, so verify_jwt is off.
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { buildDesk } from "./desk.ts";
import { prepare } from "./request.ts";
import { settings } from "./settings.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const env = (name: string) => Deno.env.get(name);
const { databaseUrl, ...config } = settings(env);
const auth = createClient(env("SUPABASE_URL")!, env("SUPABASE_ANON_KEY")!, {
  auth: { persistSession: false },
}).auth;
const desk = buildDesk({
  ...config,
  pool: new pg.Pool({ connectionString: databaseUrl, max: 2 }),
  getUser: async (token) => (await auth.getUser(token)).data.user,
});

Deno.serve(async (request) =>
  desk.handler(await prepare(request, config.siteUrl)),
);
