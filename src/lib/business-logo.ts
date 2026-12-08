import { supabase } from "./supabase";

/** Public bucket the partner profile editor uploads logos to (#340). */
export const BUSINESS_LOGO_BUCKET = "organization-assets";

/**
 * Public URL for a business logo path from `public_partner_directory`
 * (`logo_path`), `public_partner_profile_details` (`logo_path`) or
 * `public_structured_offers` (`business_logo_path`). Returns "" when there is
 * no logo, so callers fall back to the initials tile. The database only
 * returns paths inside the business's own folder (R5 C2, #442).
 */
export function businessLogoUrl(path: string | null | undefined) {
  return path && supabase
    ? supabase.storage.from(BUSINESS_LOGO_BUCKET).getPublicUrl(path).data
        .publicUrl
    : "";
}
