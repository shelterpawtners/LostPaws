const pendingOfferKey = "sp-pending-offer-sign-in";
const offerPath = /^\/offers\/[A-Za-z0-9_-]+\/?$/;

/** Login currently supports a return to a single internal offer detail. */
export function signInReturnPath(next: string | null): string {
  return next && offerPath.test(next) ? next : "/dashboard";
}

export function oauthCallbackAccessToken(url: URL): string | null {
  const fragment = new URLSearchParams(url.hash.slice(1));
  const query = url.searchParams;
  if (
    [query, fragment].some((params) => {
      const type = params.get("type");
      return (
        params.has("error") ||
        params.has("error_code") ||
        (type !== null && type !== "oauth")
      );
    })
  )
    return null;
  // The repository's Supabase clients use the implicit OAuth redirect flow.
  return fragment.get("refresh_token") ? fragment.get("access_token") : null;
}

export function rememberOAuthOfferReturn(next: string) {
  try {
    if (offerPath.test(next)) {
      sessionStorage.setItem(
        pendingOfferKey,
        JSON.stringify({ next, expiresAt: Date.now() + 15 * 60 * 1000 }),
      );
    } else {
      sessionStorage.removeItem(pendingOfferKey);
    }
  } catch {
    // The existing OAuth flow also works with storage disabled.
  }
}

export function takeOAuthOfferReturn(): string | null {
  try {
    const saved = sessionStorage.getItem(pendingOfferKey);
    sessionStorage.removeItem(pendingOfferKey);
    if (!saved) return null;
    const { next, expiresAt } = JSON.parse(saved);
    return typeof next === "string" &&
      offerPath.test(next) &&
      typeof expiresAt === "number" &&
      expiresAt > Date.now()
      ? next
      : null;
  } catch {
    return null;
  }
}
