// CL-04B claim verification Edge Function (verify_jwt = true). Routes and
// behaviour live in handler.ts; this file only wires Supabase clients and
// configuration. Not deployed and no secret set until the founder approves
// enabling it on the hosted project.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { selectClaimPinProvider } from "../_shared/claim-pin-provider.ts";
import { createClaimVerificationHandler } from "./handler.ts";

const env = (name: string) => Deno.env.get(name);
const url = env("SUPABASE_URL")!;
const anonKey = env("SUPABASE_ANON_KEY")!;
const service = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(
  createClaimVerificationHandler({
    userRpc: (jwt, fn, args) =>
      createClient(url, anonKey, {
        global: { headers: { Authorization: `Bearer ${jwt}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      }).rpc(fn, args),
    serviceRpc: (fn, args) => service.rpc(fn, args),
    selectProvider: (channel) => selectClaimPinProvider(channel, env, fetch),
  }),
);
