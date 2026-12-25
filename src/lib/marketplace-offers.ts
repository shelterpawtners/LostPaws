import type { Database } from "../../supabase/types/database";
import type { MarketSide } from "./business-catalog";
import type { MarketplaceAudience } from "./marketplace-audience";

type PublicOfferRow =
  Database["public"]["Functions"]["public_structured_offers"]["Returns"][number];
type NullableFields =
  | "details"
  | "redemption_instructions"
  | "disclosure"
  | "destination_url"
  | "event_id"
  | "event_title"
  | "image_path"
  | "starts_at"
  | "ends_at"
  | "scope_group_name"
  | "per_guardian_limit"
  | "per_pet_limit"
  | "availability_limit"
  | "remaining_quantity"
  | "business_logo_path";

export type PublicStructuredOffer = Omit<
  PublicOfferRow,
  NullableFields | "market_side"
> & {
  [Field in NullableFields]: PublicOfferRow[Field] | null;
} & { market_side: MarketSide };

export function marketSideFromAudience(audience: MarketplaceAudience) {
  if (audience === "all") return null;
  return audience === "pet" ? "pets" : "people";
}

export function structuredScopeLabel(offer: PublicStructuredOffer) {
  if (offer.scope_kind === "all") return "all products and services";
  if (offer.scope_kind === "group") return offer.scope_group_name;
  return offer.scope_item_names?.join(", ") || null;
}

export function publicStructuredOfferPath(offerId: string) {
  return "/offers/structured/" + encodeURIComponent(offerId);
}
