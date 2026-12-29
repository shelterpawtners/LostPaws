import { expect } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The owner accepts the local test terms, so the new business goes live, and
 * confirms a shop address, so it can publish in-store offers. */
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
  const address = await owner.rpc("save_business_address", {
    p_organization_id: organizationId,
    p_street_address_1: "100 Test Street",
    p_city: "Royal Oak",
    p_state: "MI",
    p_postal_code: "48067",
  });
  expect(address.error).toBeNull();
}
