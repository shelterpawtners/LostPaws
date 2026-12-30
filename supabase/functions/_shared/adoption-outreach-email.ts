// J1 (#442) adoption verification outreach: plain-text email copy and the
// provider boundary. Same pattern as claim-pin-provider.ts: a `fake` provider
// for local stacks only, and `resend` behind secrets through the shared
// Resend send path. Copy follows docs/design/CONTENT-STANDARDS.md: plain
// language, no em dashes, no clinical data, only claims the product supports.

import { isLocalSupabaseUrl, type EnvGetter } from "./claim-pin-provider.ts";
import { type FetchLike, sendResendEmail } from "./resend-email.ts";

export interface OutreachEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  idempotencyKey: string;
}

export interface OutreachSendResult {
  accepted: boolean;
  providerRef: string | null;
  errorCode?: string;
}

export interface OutreachEmailProvider {
  readonly name: string;
  send(email: OutreachEmail): Promise<OutreachSendResult>;
}

export class OutreachConfigError extends Error {}

const TIME_ZONE = "America/Detroit";

/** "December 10, 2026" for an ISO timestamp, in Michigan time. */
export function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: TIME_ZONE,
  });
}

/** "November 1, 2026" for a YYYY-MM-DD date, with no time-zone shift. */
export function formatDateOnly(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export interface ShelterOutreachInput {
  kind: "initial" | "reminder";
  /** 0 for the first email, then 1, 2 or 3. */
  reminderNumber: number;
  shelterName: string;
  shelterContactName: string | null;
  petName: string;
  approximateAdoptionDate: string | null;
  responderUrl: string;
  expiresAt: string;
  firstSentAt: string | null;
}

export const FINAL_REMINDER = 3;

/** The email a shelter receives. No Guardian contact details, no health data. */
export function shelterOutreachEmail(input: ShelterOutreachInput) {
  const shelter = input.shelterName.trim();
  const greeting = input.shelterContactName?.trim()
    ? `Hello ${input.shelterContactName.trim()},`
    : `Hello ${shelter} team,`;
  const isReminder = input.kind === "reminder";
  const isFinal = isReminder && input.reminderNumber >= FINAL_REMINDER;
  const expires = formatTimestamp(input.expiresAt);

  const subject = isFinal
    ? `Last reminder: please confirm an adoption from ${shelter}`
    : isReminder
      ? `Reminder: please confirm an adoption from ${shelter}`
      : `Please confirm an adoption from ${shelter}`;

  const opening = isReminder
    ? [
        input.firstSentAt
          ? `On ${formatTimestamp(input.firstSentAt)} we asked you to confirm an adoption from ${shelter}. We have not received an answer yet.`
          : `We recently asked you to confirm an adoption from ${shelter}. We have not received an answer yet.`,
        isFinal
          ? `This is the last reminder. The request closes on ${expires}.`
          : null,
      ]
    : [
        `A Guardian on ShelterPawtners told us they adopted a pet from ${shelter}. They asked us to check the adoption with you.`,
      ];

  const lines = [
    greeting,
    "",
    ...opening.filter((line): line is string => line !== null),
    "",
    `Pet name at adoption: ${input.petName.trim()}`,
    `Approximate adoption date: ${
      input.approximateAdoptionDate
        ? formatDateOnly(input.approximateAdoptionDate)
        : "Not provided"
    }`,
    "",
    "Open this private link to answer:",
    input.responderUrl,
    "",
    `On that page, choose "Confirm this adoption" or "I cannot confirm this adoption". No account is needed.`,
    "",
    `The link works for this one request only. It does not open the Guardian's account or any other records. It expires on ${expires}.${
      isReminder
        ? " Any earlier link we sent for this request also works until then."
        : ""
    }`,
    "",
    "If someone else handles adoption records, you can forward this email to them.",
    "",
    "ShelterPawtners partners with businesses to reward shelter adoption. A confirmed adoption can make this Guardian eligible for adoption-exclusive offers where participating businesses provide them, subject to each offer's terms.",
    "",
    "You received this email because the Guardian named this address as the shelter contact for the adoption.",
    "",
    "ShelterPawtners",
  ];

  return { subject, text: lines.join("\n") };
}

export interface GuardianExpiryInput {
  shelterName: string;
  petName: string;
}

/** The notice a Guardian receives once when the 30-day window closes. */
export function guardianExpiryEmail(input: GuardianExpiryInput) {
  const shelter = input.shelterName.trim();
  const pet = input.petName.trim();
  return {
    subject: "Your adoption confirmation request has expired",
    text: [
      "Hello,",
      "",
      `We asked ${shelter} to confirm ${pet}'s adoption. We did not receive an answer within 30 days, so the request has expired.`,
      "",
      `Nothing in ${pet}'s Digital Pet Passport has changed. You can send a new request from the Passport at any time. It helps to check the shelter email address, or to add the name of the person who handles adoptions.`,
      "",
      "ShelterPawtners",
    ].join("\n"),
  };
}

export class FakeOutreachEmailProvider implements OutreachEmailProvider {
  readonly name = "fake";
  readonly sent: OutreachEmail[] = [];
  constructor(private readonly failFor: ReadonlySet<string> = new Set()) {}

  async send(email: OutreachEmail): Promise<OutreachSendResult> {
    if (this.failFor.has(email.to)) {
      return { accepted: false, providerRef: null, errorCode: "fake_rejected" };
    }
    this.sent.push(email);
    return { accepted: true, providerRef: `fake-${this.sent.length}` };
  }
}

export class ResendOutreachEmailProvider implements OutreachEmailProvider {
  readonly name = "resend";
  constructor(
    private readonly options: {
      apiKey: string;
      from: string;
      replyTo: string | null;
      fetch: FetchLike;
    },
  ) {}

  send(email: OutreachEmail): Promise<OutreachSendResult> {
    return sendResendEmail(this.options, {
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
      idempotencyKey: email.idempotencyKey,
      replyTo: this.options.replyTo,
    });
  }
}

/**
 * The configured provider, or null when outreach email is not configured:
 * the function then sends nothing and changes no request.
 * Secrets: ADOPTION_OUTREACH_EMAIL_PROVIDER (`fake` | `resend`),
 * RESEND_API_KEY (shared with claim PINs), ADOPTION_OUTREACH_EMAIL_FROM,
 * optional ADOPTION_OUTREACH_REPLY_TO. Sibling mailers pass their own prefix.
 */
export function selectOutreachEmailProvider(
  env: EnvGetter,
  fetchImpl: FetchLike,
  prefix = "ADOPTION_OUTREACH",
): OutreachEmailProvider | null {
  const kind = env(`${prefix}_EMAIL_PROVIDER`)?.trim().toLowerCase();
  if (!kind) return null;
  if (kind === "fake") {
    if (!isLocalSupabaseUrl(env("SUPABASE_URL"))) {
      throw new OutreachConfigError(
        "The fake outreach provider only runs on a local stack",
      );
    }
    return new FakeOutreachEmailProvider();
  }
  if (kind === "resend") {
    const apiKey = env("RESEND_API_KEY")?.trim();
    const from = env(`${prefix}_EMAIL_FROM`)?.trim();
    if (!apiKey || !from) return null;
    return new ResendOutreachEmailProvider({
      apiKey,
      from,
      replyTo: env(`${prefix}_REPLY_TO`)?.trim() || null,
      fetch: fetchImpl,
    });
  }
  return null;
}

/** The public origin for responder links: https, or http on a local host. */
export function outreachSiteOrigin(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  const local = isLocalSupabaseUrl(url.origin);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    return null;
  }
  return url.origin;
}
