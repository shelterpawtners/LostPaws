// J1 (#442) adoption verification outreach Edge Function (verify_jwt = false;
// the scheduler sends x-adoption-outreach-secret). Behaviour lives in
// handler.ts; this file only wires the service client and configuration.
// Not deployed, scheduled or given secrets until the founder approves.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  outreachSiteOrigin,
  selectOutreachEmailProvider,
} from "../_shared/adoption-outreach-email.ts";
import { createOutreachHandler } from "./handler.ts";

const env = (name: string) => Deno.env.get(name);
const service = createClient(
  env("SUPABASE_URL")!,
  env("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(
  createOutreachHandler({
    serviceRpc: (fn, args) => service.rpc(fn, args),
    selectProvider: () => selectOutreachEmailProvider(env, fetch),
    invokeSecret: env("ADOPTION_OUTREACH_INVOKE_SECRET"),
    siteOrigin: outreachSiteOrigin(env("ADOPTION_OUTREACH_SITE_URL")),
  }),
);
