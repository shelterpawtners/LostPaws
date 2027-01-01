type Actor = { factors?: { status: string }[] | null };

/**
 * True when the person has no authenticator app, or this token has passed its
 * code. Call it only after Auth has validated the token: it reads the token
 * without checking the signature. The database rule is
 * private.session_strong_enough().
 */
export function passedTwoStep(actor: Actor, token: string) {
  if (!actor.factors?.some((factor) => factor.status === "verified"))
    return true;
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).aal === "aal2";
  } catch {
    return false;
  }
}
