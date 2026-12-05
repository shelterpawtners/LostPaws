export type MarketplaceAudience = "pet" | "rave" | "all";

export const MARKETPLACE_AUDIENCE_STORAGE_KEY = "sp_marketplace_audience";

export function audienceFromChannelParam(
  value: string | null,
): MarketplaceAudience {
  if (value === "pet" || value === "rave") return value;
  return "all";
}

/**
 * The offers RPC uses null for the unfiltered audience. The URL can use
 * channel=all explicitly so history can restore that selection.
 */
export function channelParamFromAudience(
  audience: MarketplaceAudience,
): "pet" | "rave" | null {
  return audience === "all" ? null : audience;
}

export function readMarketplaceAudience(): MarketplaceAudience {
  try {
    return audienceFromChannelParam(
      localStorage.getItem(MARKETPLACE_AUDIENCE_STORAGE_KEY),
    );
  } catch {
    return "all";
  }
}

export function storeMarketplaceAudience(audience: MarketplaceAudience) {
  try {
    localStorage.setItem(MARKETPLACE_AUDIENCE_STORAGE_KEY, audience);
  } catch {
    // Browsing continues if the browser has disabled storage.
  }
}
