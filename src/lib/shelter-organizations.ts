import { supabase } from "./supabase";

export type ShelterOrg = { id: string; name: string };

type MembershipRow = {
  organization_id: string;
  organizations: {
    public_name: string;
    organization_type_code: string;
    status: string;
  } | null;
};

/** Active shelters and rescues the user is an active member of. */
export async function loadShelterOrgs(userId: string): Promise<ShelterOrg[]> {
  if (!supabase) throw new Error("Connection unavailable");
  const { data, error } = await supabase
    .from("organization_memberships")
    .select(
      "organization_id,organizations(public_name,organization_type_code,status)",
    )
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) throw error;
  return ((data ?? []) as unknown as MembershipRow[])
    .filter(
      (r) =>
        r.organizations?.status === "active" &&
        ["shelter", "rescue"].includes(r.organizations.organization_type_code),
    )
    .map((r) => ({
      id: r.organization_id,
      name: r.organizations?.public_name ?? "Your shelter",
    }));
}
