// CL-07 (#607 S2) adoption invitation and reminder email copy: plain text plus
// a small HTML version with one button. No clinical data, no em dashes.

import { formatTimestamp } from "./adoption-outreach-email.ts";

/**
 * The consent sentences below are NOT approved. An attorney reviews them (and
 * the shelter adoption agreement wording, P-CL07-1) before any email goes to a
 * real adopter. Change this marker only with that approval on record.
 */
export const CONSENT_WORDING_STATUS = "pending_attorney_review";

export function consentLine(shelter: string, pet: string) {
  return `${shelter} gave ShelterPawtners your name and email address. We use them only to contact you about ${pet}, your ShelterCARD and what ShelterPawtners offers. You can stop these emails at any time.`;
}

/**
 * The accept page reads the token after `#`, like Guardian invitations: a
 * browser never sends that part, so the link stays out of server logs.
 */
export function acceptInviteUrl(origin: string, token: string) {
  return `${origin}/adopted/invite#token=${encodeURIComponent(token)}`;
}

/** Stops all adoption invitation email to this address, without signing in. */
export function stopEmailUrl(origin: string, token: string) {
  return `${origin}/adopted/stop-email#token=${encodeURIComponent(token)}`;
}

export interface ActivationInviteInput {
  kind: "invitation" | "reminder";
  adopterName: string;
  shelterName: string;
  petName: string;
  acceptUrl: string;
  stopUrl: string;
  expiresAt: string;
  /** The sender's postal address, printed in every email. */
  postalAddress: string;
}

/** One line of user-entered text: no line breaks or runs of spaces. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char]!,
  );

export function activationInviteEmail(input: ActivationInviteInput) {
  const shelter = oneLine(input.shelterName);
  const pet = oneLine(input.petName);
  const name = oneLine(input.adopterName);
  const expires = formatTimestamp(input.expiresAt);
  const isReminder = input.kind === "reminder";

  const subject = isReminder
    ? `Reminder: ${pet}'s ShelterCARD from ${shelter} is waiting`
    : `${shelter} invites you to claim ${pet}'s ShelterCARD`;

  const greeting = name ? `Hello ${name},` : "Hello,";
  const before = [
    ...(isReminder ? ["This is a reminder about an earlier invitation."] : []),
    `${shelter} recorded that you adopted ${pet}. Accept the invitation to add ${pet} to your free ShelterPawtners account. You can sign in or join on the way.`,
  ];
  const button = `See ${pet}'s invitation`;
  const after = [
    `This private link works for this invitation only and expires on ${expires}. Do not forward it.`,
    `Not you, or did you not adopt ${pet}? You can ignore this email. ${pet} is not added to anyone's account unless the invitation is accepted.`,
    consentLine(shelter, pet),
    `ShelterPawtners, ${oneLine(input.postalAddress)}`,
  ];

  // Pending wording, like the consent line (CONSENT_WORDING_STATUS).
  const stop = "Stop emailing me about adoptions";

  const text = [
    greeting,
    ...before,
    `${button}:\n${input.acceptUrl}`,
    ...after,
    `${stop}:\n${input.stopUrl}`,
  ].join("\n\n");

  const p = (line: string) => `<p>${escapeHtml(line)}</p>`;
  const html = [
    '<div style="font-family:Manrope,Segoe UI,system-ui,sans-serif;font-size:16px;line-height:1.5;color:#13213b">',
    p(greeting),
    ...before.map(p),
    `<p><a href="${escapeHtml(input.acceptUrl)}" style="display:inline-block;padding:14px 22px;border-radius:8px;background:#7e3fc9;color:#ffffff;font-weight:bold;text-decoration:none">${escapeHtml(button)}</a></p>`,
    ...after.map(p),
    `<p><a href="${escapeHtml(input.stopUrl)}">${escapeHtml(stop)}</a></p>`,
    "</div>",
  ].join("\n");

  return { subject, text, html };
}
