import { expect } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The owner accepts the local test terms, so the new business goes live. */
export async function acceptBusinessTerms(
  owner: SupabaseClient,
  organizationId: string,
) {
  const accepted = await owner.rpc("accept_business_terms", {
    p_organization_id: organizationId,
    p_terms_version: "local-test",
    p_accepted: true,
  });
  expect(accepted.error).toBeNull();
}
