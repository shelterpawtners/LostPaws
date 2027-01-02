// The helpdesk itself. No Node-only imports, so the same file runs in Node and
// in a Supabase Edge Function.
import { buildHelpdesk, postgresAdapter } from "better-helpdesk";
import { makeIdentify, type AuthUser } from "./identify.ts";
import { render, type Transport } from "./email.ts";
import { aiAdapter, type AiSettings } from "./ai.ts";

export type DeskOptions = {
  pool: unknown;
  getUser: (token: string) => Promise<AuthUser | null>;
  send: Transport;
  /** Left out, the desk has no AI features. */
  ai?: AiSettings;
  siteUrl: string;
  inboundSecret: string;
  jobsSecret: string;
  replyDomain: string;
  /** Tests only: where DKIM keys are looked up. */
  dnsResolver?: unknown;
};

export function buildDesk(o: DeskOptions) {
  return buildHelpdesk({
    db: postgresAdapter({ pool: o.pool as never }),
    referencePrefix: "SP",
    referenceFormat: "###X-###X", // not guessable from a neighbour's number
    teamName: { en: "ShelterPawtners support" },
    basePath: "/api/helpdesk",
    adminUrl: `${o.siteUrl}/admin/support-desk`,
    inboxes: {
      support: {
        public: false, // signed-in members only; strangers write by email
        replyPromise: { en: "We usually answer within one business day." },
      },
    },
    inboundInbox: "support",
    identify: makeIdentify(o.getUser),
    email: { send: (message) => o.send(render(message as never)) },
    replyToAddress: (reference) => `support+${reference}@${o.replyDomain}`,
    inboundWebhookSecret: o.inboundSecret,
    dnsResolver: o.dnsResolver as never,
    jobsSecret: o.jobsSecret,
    ai: o.ai ? (aiAdapter(o.ai) as never) : undefined,
    features: { deals: false },
  });
}
