// Everything the function reads from its environment, with safe defaults: no
// email leaves and no AI is called unless both are set on purpose.
import type { AiSettings } from "./ai.ts";
import { resendTransport, type Transport } from "./email.ts";

type Env = (name: string) => string | undefined;

export function settings(env: Env) {
  const need = (name: string) => {
    const value = env(name);
    if (!value) throw new Error(`${name} is not set`);
    return value;
  };
  // Plain http only happens on a local stack; test switches work nowhere else.
  const local = need("SUPABASE_URL").startsWith("http://");

  let send: Transport = async (mail) =>
    console.log(`support email not sent (off): ${mail.subject.length} chars`);
  const outbox = local ? env("SUPPORT_TEST_OUTBOX_URL") : undefined;
  if (outbox) {
    send = async (mail) =>
      void (await fetch(outbox, {
        method: "POST",
        body: JSON.stringify(mail),
      }));
  } else if (env("SUPPORT_EMAIL_ENABLED") === "true") {
    send = resendTransport(need("RESEND_API_KEY"), need("SUPPORT_EMAIL_FROM"));
  }

  let ai: AiSettings | undefined;
  const provider = env("SUPPORT_AI_PROVIDER");
  if (provider === "stand-in" && local) ai = { provider };
  else if (provider === "anthropic") {
    ai = {
      provider,
      apiKey: need("SUPPORT_AI_KEY"),
      model: need("SUPPORT_AI_MODEL"),
    };
  } else if (provider === "openai-compatible") {
    ai = {
      provider,
      apiKey: need("SUPPORT_AI_KEY"),
      model: need("SUPPORT_AI_MODEL"),
      baseUrl: need("SUPPORT_AI_BASE_URL"),
    };
  }

  // Who the provider may read: sign-in emails separated by commas, or "*" for
  // everyone. Unset means no AI at all, so it is never on by accident.
  const onlyFor = (env("SUPPORT_AI_ONLY_FOR") ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (!onlyFor.length) ai = undefined;

  const webhookSecret = env("SUPPORT_RESEND_WEBHOOK_SECRET");
  const replyDomain = env("SUPPORT_REPLY_DOMAIN") ?? "support.invalid";
  const resend = webhookSecret
    ? {
        webhookSecret,
        replyDomain,
        apiKey: need("RESEND_API_KEY"),
        apiBase:
          (local && env("SUPPORT_TEST_RESEND_URL")) || "https://api.resend.com",
      }
    : undefined;

  const testKey = local ? env("SUPPORT_TEST_DKIM_PUBLIC") : undefined;
  return {
    send,
    ai,
    aiOnlyFor: onlyFor.includes("*") ? undefined : onlyFor,
    siteUrl: env("SITE_URL") ?? "https://shelterpawtners.com",
    replyDomain,
    resend,
    autoAnswer: env("SUPPORT_AI_AUTO") === "true",
    inboundSecret: need("HELPDESK_INBOUND_SECRET"),
    jobsSecret: need("HELPDESK_JOBS_SECRET"),
    databaseUrl: need("HELPDESK_DATABASE_URL"),
    dnsResolver: testKey
      ? async (name: string) => {
          if (name === "proof._domainkey.example.test")
            return [[`v=DKIM1; k=rsa; p=${testKey}`]];
          throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
        }
      : undefined,
  };
}
