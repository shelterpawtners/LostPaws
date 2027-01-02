// Store checkout (#607), test mode only. verify_jwt = false so a visitor can
// buy. Not deployed or given secrets until the owner approves.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createStoreCheckoutHandler, type OrderLine } from "./handler.ts";

const env = (name: string) => Deno.env.get(name);
const service = createClient(
  env("SUPABASE_URL")!,
  env("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(
  createStoreCheckoutHandler({
    serviceRpc: (fn, args) => service.rpc(fn, args),
    orderLines: async (orderId) => {
      const { data, error } = await service
        .from("store_order_lines")
        .select("name_snapshot,unit_price_minor,quantity,size")
        .eq("order_id", orderId);
      if (error) throw error;
      return data as OrderLine[];
    },
    userId: async (jwt) =>
      (await service.auth.getUser(jwt)).data.user?.id ?? null,
    fetch,
    secretKey: env("STRIPE_SECRET_KEY"),
    siteUrl: env("STORE_SITE_URL"),
    shippingMinor: Number(env("STORE_SHIPPING_MINOR") ?? 0) || 0,
  }),
);
