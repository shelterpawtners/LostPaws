import {
  invitationPath,
  invitationReturn,
  invitationToken,
} from "./guardianship-invitation-link";
import {
  adoptionClaimPath,
  codeFromHash,
  normalizeSignupCode,
} from "./adopted-out";
import { adoptionInvitePath } from "./adoption-invite";

const pendingReturnKey = "sp-pending-offer-sign-in";
const offerPath = /^\/offers\/(?:structured\/)?[A-Za-z0-9_-]+\/?$/;
const petCardPath =
  /^\/pets\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/card$/i;
const onboardingPath =
  /^\/onboarding\/(?:guardian|shelter|petbiz|rave_vendor)(?:\?partner=[a-z0-9_-]+)?$/i;
const listingId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function signInReturnPath(next: string | null, hash = ""): string {
  if (next && offerPath.exec(next)?.[0] === next) return next;
  if (next && petCardPath.exec(next)?.[0] === next) return next;
  if (next && onboardingPath.exec(next)?.[0] === next) return next;
  if (next?.startsWith("/directory?")) {
    const query = new URLSearchParams(next.slice("/directory?".length));
    const claim = query.get("claim") ?? "";
    const name = query.get("name") ?? "";
    if (
      query.get("browse") === "listings" &&
      listingId.test(claim) &&
      query.get("listing") === claim
    ) {
      return `/directory?${new URLSearchParams({ browse: "listings", listing: claim, claim })}`;
    }
    if (query.get("browse") === "listings" && listingId.test(claim) && name) {
      return `/directory?${new URLSearchParams({ browse: "listings", claim, name })}`;
    }
  }
  if (next === invitationPath || next?.startsWith(invitationPath + "#")) {
    const token = invitationToken(
      next === invitationPath ? hash : next.slice(invitationPath.length),
    );
    if (token) return invitationReturn(token);
  }
  if (next === adoptionInvitePath) return adoptionInvitePath;
  if (next === adoptionClaimPath && !hash) return adoptionClaimPath;
  if (next === adoptionClaimPath || next?.startsWith(adoptionClaimPath + "#")) {
    const code = codeFromHash(
      next === adoptionClaimPath ? hash : next.slice(adoptionClaimPath.length),
    );
    if (normalizeSignupCode(code)) return `${adoptionClaimPath}#code=${code}`;
  }
  return "/dashboard";
}

/** The page a new Guardian came from, when sign-up should bring them back to
 * it: an offer, their pet's card, or their shelter's invitation or code.
 * Anything else gets normal onboarding. */
export function guardianSignupReturn(
  next: string | null,
  hash = "",
): string | null {
  if (!next) return null;
  const path = signInReturnPath(next, hash);
  if (
    path === "/dashboard" ||
    path.startsWith("/directory?") ||
    path.startsWith("/onboarding/")
  )
    return null;
  return path.startsWith(invitationPath) ? null : path;
}

export function guardianJoinPath(back: string): string {
  const [path, fragment] = back.split("#");
  const query = new URLSearchParams({ type: "guardian", next: path });
  return `/register?${query}${fragment ? `#${fragment}` : ""}`;
}

function canRemember(next: string) {
  return next !== "/dashboard" && signInReturnPath(next) === next;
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

export function rememberOAuthReturn(next: string) {
  try {
    if (canRemember(next)) {
      sessionStorage.setItem(
        pendingReturnKey,
        JSON.stringify({ next, expiresAt: Date.now() + 15 * 60 * 1000 }),
      );
    } else {
      sessionStorage.removeItem(pendingReturnKey);
    }
  } catch {
    // The existing OAuth flow also works with storage disabled.
  }
}

export function takeOAuthReturn(): string | null {
  try {
    const saved = sessionStorage.getItem(pendingReturnKey);
    sessionStorage.removeItem(pendingReturnKey);
    if (!saved) return null;
    const { next, expiresAt } = JSON.parse(saved);
    return typeof next === "string" &&
      canRemember(next) &&
      typeof expiresAt === "number" &&
      expiresAt > Date.now()
      ? next
      : null;
  } catch {
    return null;
  }
}

/** Navigation state after any sign-in (password or OAuth). The dashboard
 * sends platform administrators on to Administration when it sees
 * `fromSignIn` (W-056). */
export function signInNavigationState(next: string) {
  return next === "/dashboard" ? { fromSignIn: true } : undefined;
}
