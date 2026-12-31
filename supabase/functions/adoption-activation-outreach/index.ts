// CL-07 (#607 S2) adoption invitation Edge Function (verify_jwt = false; the
// scheduler sends x-adoption-invite-secret). Behaviour lives in handler.ts;
// this file only wires the service client and configuration.
// Not deployed, scheduled or given secrets until the owner approves.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  outreachSiteOrigin,
  selectOutreachEmailProvider,
} from "../_shared/adoption-outreach-email.ts";
import { createActivationInviteHandler } from "./handler.ts";

const env = (name: string) => Deno.env.get(name);
const service = createClient(
  env("SUPABASE_URL")!,
  env("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(
  createActivationInviteHandler({
    serviceRpc: (fn, args) => service.rpc(fn, args),
    selectProvider: () =>
      selectOutreachEmailProvider(env, fetch, "ADOPTION_INVITE"),
    invokeSecret: env("ADOPTION_INVITE_INVOKE_SECRET"),
    siteOrigin: outreachSiteOrigin(env("ADOPTION_INVITE_SITE_URL")),
    postalAddress: env("ADOPTION_INVITE_POSTAL_ADDRESS"),
  }),
);
