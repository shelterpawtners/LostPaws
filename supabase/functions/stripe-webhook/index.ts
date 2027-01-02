// Store payment events (#607), test mode only. verify_jwt = false: the handler
// checks the processor's signature. Not deployed until the owner approves.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createStripeWebhookHandler } from "./handler.ts";

const env = (name: string) => Deno.env.get(name);
const service = createClient(
  env("SUPABASE_URL")!,
  env("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(
  createStripeWebhookHandler({
    serviceRpc: (fn, args) => service.rpc(fn, args),
    signingSecret: env("STRIPE_WEBHOOK_SECRET"),
  }),
);
