/**
 * The pet's own shelter's public page, for the strip on the back of the
 * ShelterCARD (issue 699). The certificate says which organization confirmed
 * the adoption; the public directory says which claimed listing is that
 * organization's; the page read says whether the shelter has published it.
 * All three must agree, or there is no link. Reads only.
 */
import { loadWelfareListings } from "./directory-listings";
import { loadPublicPage } from "./shelter-page";
import { supabase } from "./supabase";

export async function loadCardShelterPage(
  petId: string,
  certificateCode: string,
): Promise<string | undefined> {
  if (!supabase) return;
  const { data, error } = await supabase
    .from("pawsport_certificates")
    .select("shelter_organization_id, shelter_name")
    .eq("pet_id", petId)
    .eq("certificate_code", certificateCode)
    .maybeSingle();
  const organizationId = data?.shelter_organization_id;
  if (error || !organizationId) return;
  const found = await loadWelfareListings({
    q: data.shelter_name,
    city: "",
    limit: 100,
  });
  if (found.failed) return;
  // Matched on the organization, never on the name alone: two shelters can
  // share a name. Only a claimed listing carries its organization.
  const listing = found.rows.find(
    (row) => row.organization_id === organizationId,
  );
  if (!listing || !(await loadPublicPage(listing.listing_id))) return;
  return listing.listing_id;
}
