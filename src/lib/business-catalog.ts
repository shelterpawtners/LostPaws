import type { Database, Tables } from "../../supabase/types/database";
import { supabase } from "./supabase";

export const businessCatalogPath = "/business/catalog";
export const marketSides = ["pets", "people"] as const;
export type MarketSide = (typeof marketSides)[number];
export const marketSideNames: Record<MarketSide, string> = {
  pets: "Pets",
  people: "People",
};

export type CatalogGroup = Pick<
  Tables<"catalog_item_groups">,
  | "id"
  | "market_side"
  | "name"
  | "revision"
  | "sort_order"
  | "status"
  | "taxonomy_category_id"
>;
export type CatalogItem = Pick<
  Tables<"catalog_items">,
  | "id"
  | "market_side"
  | "display_name"
  | "item_group_id"
  | "kind"
  | "revision"
  | "status"
  | "taxonomy_category_id"
> & { sort_order: number };
export type OrganizationMarketSide = Pick<
  Tables<"organization_market_sides">,
  "market_side" | "status"
>;
type CatalogOrganizationFields = Pick<
  Tables<"organizations">,
  "id" | "public_name" | "organization_type" | "status"
>;
export type CatalogOrganization = CatalogOrganizationFields & {
  role: string;
};
export type BusinessCatalog = {
  sides: OrganizationMarketSide[];
  groups: CatalogGroup[];
  items: CatalogItem[];
};

type Functions = Database["public"]["Functions"];
export type CatalogRpcName =
  | "set_organization_market_side"
  | "create_catalog_item_group"
  | "update_catalog_item_group"
  | "set_catalog_item_group_status"
  | "create_catalog_item"
  | "update_catalog_item"
  | "set_catalog_item_status";

// Generated types omit nullability for RPC arguments. The catalog contract
// explicitly accepts null for an ungrouped or uncategorized record.
type NullableCatalogArgs<T> = {
  [K in keyof T]: K extends "p_item_group_id" | "p_taxonomy_category_id"
    ? T[K] | null
    : T[K];
};
export type CatalogRpcArgs<N extends CatalogRpcName> = NullableCatalogArgs<
  Functions[N]["Args"]
>;

export async function runCatalogOperation<N extends CatalogRpcName>(
  name: N,
  args: CatalogRpcArgs<N>,
): Promise<Functions[N]["Returns"][number]> {
  if (!supabase) throw new Error("Catalog connection unavailable");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  if (!Array.isArray(data) || !data[0])
    throw new Error("Missing catalog result");
  return data[0];
}

export async function loadCatalogOrganizations(userId: string) {
  if (!supabase) throw new Error("Catalog connection unavailable");
  const [memberships, roles] = await Promise.all([
    supabase
      .from("organization_memberships")
      .select("role, organizations(id,public_name,organization_type,status)")
      .eq("user_id", userId)
      .eq("status", "active")
      .overrideTypes<
        { role: string; organizations: CatalogOrganizationFields | null }[],
        { merge: false }
      >(),
    supabase
      .from("user_roles")
      .select("role_code")
      .eq("user_id", userId)
      .eq("role_code", "platform_admin")
      .is("revoked_at", null),
  ]);
  if (memberships.error) throw memberships.error;
  if (roles.error) throw roles.error;
  const orgs: CatalogOrganization[] = [];
  for (const membership of memberships.data) {
    const org = membership.organizations;
    if (
      org?.organization_type === "pet_business" ||
      org?.organization_type === "rave_vendor"
    ) {
      orgs.push({ ...org, role: membership.role });
    }
  }
  return { orgs, isPlatformAdmin: !!roles.data?.length };
}

export async function loadBusinessCatalog(
  organizationId: string,
): Promise<BusinessCatalog> {
  if (!supabase) throw new Error("Catalog connection unavailable");
  const [sides, groups, items] = await Promise.all([
    supabase
      .from("organization_market_sides")
      .select("market_side,status")
      .eq("organization_id", organizationId),
    supabase
      .from("catalog_item_groups")
      .select(
        "id,market_side,name,revision,sort_order,status,taxonomy_category_id",
      )
      .eq("organization_id", organizationId),
    supabase
      .from("catalog_items")
      .select(
        "id,market_side,display_name,item_group_id,kind,revision,status,taxonomy_category_id,sort_order",
      )
      .eq("organization_id", organizationId),
  ]);
  if (sides.error) throw sides.error;
  if (groups.error) throw groups.error;
  if (items.error) throw items.error;
  return { sides: sides.data, groups: groups.data, items: items.data };
}

export function catalogPermissions(role: string, isPlatformAdmin: boolean) {
  const canActivateSide =
    isPlatformAdmin || role === "owner" || role === "administrator";
  return {
    canActivateSide,
    canEditCatalog: canActivateSide || role === "publisher",
  };
}

export function sortCatalogGroups(groups: CatalogGroup[]) {
  return [...groups].sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
}

export function sortCatalogItems(items: CatalogItem[]) {
  return [...items].sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      a.display_name.localeCompare(b.display_name) ||
      a.id.localeCompare(b.id),
  );
}

export const catalogReorderLimit = 1000;

export function moveCatalogItem(
  ids: readonly string[],
  id: string,
  direction: -1 | 1,
) {
  const from = ids.indexOf(id);
  const to = from + direction;
  if (
    from < 0 ||
    to < 0 ||
    to >= ids.length ||
    ids.length > catalogReorderLimit
  )
    return null;
  const reordered = [...ids];
  [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
  return reordered;
}

// #372 contract until catalog item order is in the generated types.
export type CatalogReorderArgs = {
  p_organization_id: string;
  p_market_side: MarketSide;
  p_item_group_id: string | null;
  p_item_ids: string[];
};
export type CatalogReorderRow = { item_id: string; sort_order: number };

export async function reorderCatalogItems(
  args: CatalogReorderArgs,
): Promise<CatalogReorderRow[]> {
  if (!supabase) throw new Error("Catalog connection unavailable");
  const result = await supabase.rpc("reorder_catalog_items", args);
  if (result.error) throw result.error;
  if (
    !Array.isArray(result.data) ||
    !args.p_item_ids.every((id, index) => result.data[index]?.item_id === id)
  )
    throw new Error("Incomplete catalog order");
  return result.data;
}

export function catalogFailure(error: unknown, itemOrder = false) {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  switch (code) {
    case "40001":
      return {
        stale: true,
        message: itemOrder
          ? "This item list changed. Reload the catalog, then try moving the item again."
          : "This record changed since you opened it. Reload the catalog to review the latest version.",
      };
    case "42501":
      return {
        stale: false,
        message:
          "You don’t have permission to make this change, or this business is no longer active.",
      };
    case "23503":
      return {
        stale: false,
        message: "That group is unavailable for this business and market side.",
      };
    case "23514":
      return {
        stale: false,
        message:
          "The current market side, group, or item status prevents this change. Check the catalog and try again.",
      };
    case "22023":
      return {
        stale: false,
        message:
          "The catalog could not accept those details. Review the fields and try again.",
      };
    default:
      return {
        stale: false,
        message: "We couldn’t confirm the change. Try again.",
      };
  }
}
