import { codeFromHash, normalizeSignupCode } from "./adopted-out";

/**
 * Keeps a shelter's invitation (or sign-up code) while its adopter joins.
 * Email confirmation can open a new tab and replaces the address fragment, so
 * the secret waits in this browser instead of travelling in the return link.
 */
export const adoptionInvitePath = "/adopted/invite";

const inviteKey = "sp-adoption-invite";
const codeKey = "sp-adoption-code";
const keepFor = 24 * 60 * 60 * 1000;
const tokenShape = /^[A-Za-z0-9_-]{32,200}$/;

/** The token from an email link, after the `#` as in Guardian invitations. */
export function inviteTokenFromLink(hash: string) {
  const token = new URLSearchParams(hash.slice(1)).get("token");
  return token && tokenShape.test(token) ? token : null;
}

function keep(key: string, value: string) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ value, expiresAt: Date.now() + keepFor }),
    );
  } catch {
    // Without storage the adopter opens the email link again after joining.
  }
}

function kept(key: string): string | null {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return null;
    const { value, expiresAt } = JSON.parse(saved);
    if (typeof value === "string" && expiresAt > Date.now()) return value;
    localStorage.removeItem(key);
  } catch {
    // Unreadable or blocked storage counts as nothing kept.
  }
  return null;
}

function forget(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to clear when storage is blocked.
  }
}

export const keepInviteToken = (token: string) => keep(inviteKey, token);
export function keptInviteToken() {
  const token = kept(inviteKey);
  return token && tokenShape.test(token) ? token : null;
}
export const forgetInviteToken = () => forget(inviteKey);

/** A scanned sign-up code, kept when its adopter has to create an account. */
export function keepSignupCode(hash: string) {
  const code = codeFromHash(hash);
  if (normalizeSignupCode(code)) keep(codeKey, code);
}
export const keptSignupCode = () => kept(codeKey) ?? "";
export const forgetSignupCode = () => forget(codeKey);
