// The support desk function, on a local Supabase only. Serve it with
// SUPPORT_TEST_OUTBOX_URL=http://127.0.0.1:4181, SUPPORT_AI_PROVIDER=stand-in,
// SUPPORT_REPLY_DOMAIN=support.example.test and SUPPORT_TEST_DKIM_PUBLIC, set
// DESK_URL to it, then: node --test --test-concurrency=1 scripts/support-desk-check.ts
// Needs SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
// HELPDESK_DATABASE_URL (the helpdesk_app login), HELPDESK_INBOUND_SECRET,
// HELPDESK_JOBS_SECRET and a throwaway SUPPORT_TEST_DKIM_PRIVATE key.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { dkimSign } from "mailauth/lib/dkim/sign.js";

const url = process.env.SUPABASE_URL!;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url))
  throw new Error("local Supabase only");
const desk = process.env.DESK_URL ?? `${url}/functions/v1/helpdesk`;
const sql = (query: string) =>
  execFileSync(
    "psql",
    [
      process.env.HELPDESK_DATABASE_URL!,
      "-v",
      "ON_ERROR_STOP=1",
      "-Atc",
      query,
    ],
    { stdio: "pipe" },
  ).toString();

// Stands in for the mail service.
const sentMail: any[] = [];
const mailbox = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  sentMail.push(JSON.parse(body));
  res.end();
});
before(
  () =>
    new Promise<void>((done) =>
      mailbox.listen(4181, "127.0.0.1", () => done()),
    ),
);
after(() => void mailbox.close());
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

type Person = {
  email: string;
  cookie: string;
  token: string;
  client: ReturnType<typeof createClient>;
};
let a: Person, b: Person, agent: Person;
let conversationId: string;
let reference: string;

async function person(
  label: string,
  app_metadata: Record<string, unknown> = {},
): Promise<Person> {
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const password = randomUUID();
  const made = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata,
  });
  if (made.error) throw made.error;
  const client = createClient(url, process.env.SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw error;
  const token = data.session.access_token;
  return { email, token, client, cookie: `sp_support_session=${token}` };
}

async function call(
  who: Person | null,
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const response = await fetch(`${desk}/${path}`, {
    method,
    headers: {
      ...(who ? { cookie: who.cookie } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: response.status, data };
}
const jobs = () =>
  fetch(`${desk}/jobs`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.HELPDESK_JOBS_SECRET}` },
  });
const outbox = async () => sentMail;
const inbound = (raw: string, secret = process.env.HELPDESK_INBOUND_SECRET) =>
  fetch(`${desk}/inbound/`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "content-type": "message/rfc822",
    },
    body: raw,
  });
const mail = (from: string, to: string, subject: string, body: string) =>
  `From: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nMessage-ID: <${randomUUID()}@example.test>\r\nDate: ${new Date().toUTCString()}\r\nContent-Type: text/plain\r\n\r\n${body}\r\n`;

// What a real mail provider does to outgoing mail.
async function signed(raw: string) {
  const { signatures } = await dkimSign(raw, {
    canonicalization: "relaxed/relaxed",
    algorithm: "rsa-sha256",
    signTime: new Date(),
    signatureData: [
      {
        signingDomain: "example.test",
        selector: "proof",
        privateKey: process.env.SUPPORT_TEST_DKIM_PRIVATE!,
      },
    ],
  });
  return signatures + raw;
}

before(async () => {
  a = await person("member-a");
  b = await person("member-b");
  agent = await person("agent", { support_agent: true });
});

test("sign-in: a member's app session is accepted, a missing or forged one is not", async () => {
  assert.equal((await call(a, "widget/session?inbox=support")).status, 200);
  const made = await call(a, "widget/conversations", {
    inbox: "support",
    type: "question",
    body: "My claim code did not arrive.",
  });
  assert.ok(made.status < 300, JSON.stringify(made.data));
  conversationId = made.data.conversation.id;
  reference = made.data.conversation.reference;
  assert.equal(
    (
      await call(null, "widget/conversations", {
        inbox: "support",
        type: "question",
        body: "hi",
        email: a.email,
      })
    ).status,
    401,
  );
  const forged = {
    ...a,
    cookie: `sp_support_session=${a.token.slice(0, -6)}AAAAAA`,
  };
  assert.notEqual(
    (await call(forged, `widget/conversations/${conversationId}`)).status,
    200,
  );
});

test("access: another member cannot read, write, rate or share the case", async () => {
  const path = `widget/conversations/${conversationId}`;
  assert.equal((await call(a, path)).status, 200);
  assert.equal((await call(b, path)).status, 404);
  assert.equal(
    (await call(b, `${path}/messages`, { body: "let me in" })).status,
    404,
  );
  assert.notEqual(
    (await call(b, path, { status: "resolved" }, "PATCH")).status,
    200,
  );
  assert.notEqual(
    (await call(b, `${path}/rating`, { rating: "bad" })).status,
    200,
  );
  const list = await call(b, "widget/session?inbox=support");
  assert.ok(!JSON.stringify(list.data).includes(conversationId));
});

test("access: claiming someone's address gives nothing", async () => {
  const path = `widget/conversations/${conversationId}`;
  assert.notEqual(
    (
      await call(
        b,
        "widget/contact",
        { inbox: "support", name: a.email },
        "PATCH",
      )
    ).status,
    200,
  );
  assert.notEqual(
    (await call(b, "widget/code", { inbox: "support", email: a.email })).status,
    200,
  );
  // A member can edit their own profile data; it must not change who they are here.
  await b.client.auth.updateUser({
    data: { email: a.email, support_agent: true, full_name: a.email },
  });
  assert.equal((await call(b, path)).status, 404);
  assert.equal((await call(b, "agent/conversations")).status, 403);
  // A stranger mailing with the case number does not get into the case by email.
  const stranger = `stranger-${randomUUID().slice(0, 6)}@example.test`;
  assert.equal(
    (
      await inbound(
        mail(
          stranger,
          `support+${reference}@support.example.test`,
          `Re: [${reference}]`,
          "stranger text",
        ),
      )
    ).status,
    202,
  );
  const seen = await call(a, path);
  assert.ok(
    !JSON.stringify(seen.data).includes("stranger text"),
    "stranger's mail appeared in the member's case",
  );
});

test("access: the inbox is for agents only, and sign-out ends access", async () => {
  assert.equal((await call(null, "agent/conversations")).status, 401);
  assert.equal((await call(a, "agent/conversations")).status, 403);
  assert.equal((await call(agent, "agent/conversations")).status, 200);
  const gone = await person("signed-out");
  assert.equal((await call(gone, "widget/session?inbox=support")).status, 200);
  await gone.client.auth.signOut();
  const after = await call(gone, "agent/conversations");
  assert.equal(after.status, 401);
});

test("email: an agent reply is queued, sent by the job, and the answer threads back", async () => {
  const reply = await call(
    agent,
    `agent/conversations/${conversationId}/messages`,
    { body: "Here is a new code.", internal: false },
  );
  assert.ok(reply.status < 300, JSON.stringify(reply.data));
  assert.equal(
    (
      await fetch(`${desk}/jobs`, {
        method: "POST",
        headers: { authorization: "Bearer wrong" },
      })
    ).status,
    401,
  );
  // Member emails wait a couple of minutes, so someone reading on screen is not
  // mailed. Bring the queued send forward instead of waiting.
  await jobs();
  assert.ok(
    !(await outbox()).some(
      (m) => m.to === a.email && m.text.includes("Here is a new code."),
    ),
  );
  sql("update helpdesk.job set run_at = now() where kind = 'notify-customer'");
  assert.equal((await jobs()).status, 200);
  const sent = (await outbox()).find(
    (m) => m.to === a.email && m.text.includes("Here is a new code."),
  );
  assert.ok(sent, "no reply email in the outbox");
  assert.equal(sent.replyTo, `support+${reference}@support.example.test`);
  assert.equal(
    (
      await inbound(
        mail(a.email, sent.replyTo, sent.subject, "That worked, thank you."),
        "wrong",
      )
    ).status,
    401,
  );
  const view = async () =>
    JSON.stringify(
      (await call(agent, `agent/conversations/${conversationId}`)).data,
    );
  // Unsigned mail that claims to be the member is kept out of their case.
  assert.equal(
    (await inbound(mail(a.email, sent.replyTo, sent.subject, "forged sender")))
      .status,
    202,
  );
  assert.ok(
    !(await view()).includes("forged sender"),
    "unsigned mail joined the member's case",
  );
  const genuine = await signed(
    mail(a.email, sent.replyTo, sent.subject, "That worked, thank you."),
  );
  assert.equal((await inbound(genuine)).status, 202);
  assert.ok(
    (await view()).includes("That worked, thank you."),
    "signed email reply did not thread",
  );
});

test("email: new mail from a stranger opens its own case", async () => {
  const subject = `New question ${randomUUID().slice(0, 6)}`;
  assert.equal(
    (
      await inbound(
        mail(
          "new.person@example.test",
          "support@support.example.test",
          subject,
          "Do you work with cats?",
        ),
      )
    ).status,
    202,
  );
  const list = await call(agent, "agent/conversations");
  assert.ok(JSON.stringify(list.data).includes(subject));
});

test("AI: an agent can ask for a draft; a member cannot", async () => {
  const draft = await call(
    agent,
    `agent/conversations/${conversationId}/draft`,
    {},
  );
  assert.ok(draft.status < 300, JSON.stringify(draft.data));
  assert.ok(
    JSON.stringify(draft.data).includes("Stand-in AI draft."),
    JSON.stringify(draft.data),
  );
  assert.equal(
    (await call(a, `agent/conversations/${conversationId}/draft`, {})).status,
    403,
  );
});

test("database: the desk login cannot read our tables, and the data API cannot see the desk", async () => {
  sql("select count(*) from helpdesk.conversation");
  for (const table of [
    "public.support_tickets",
    "public.pet_profiles",
    "auth.users",
  ]) {
    assert.throws(
      () => sql(`select * from ${table} limit 1`),
      /permission denied|does not exist/,
      table,
    );
  }
  const api = await fetch(`${url}/rest/v1/conversation`, {
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY!,
      "accept-profile": "helpdesk",
    },
  });
  assert.notEqual(api.status, 200);
});

test("privacy: codes in the page address are not stored with a request", async () => {
  const made = await call(a, "widget/conversations", {
    inbox: "support",
    type: "question",
    body: "A page did not load.",
    context: {
      url: "https://example.test/claim?code=SECRET123#token=SECRET456",
      errors: ["SECRET789"],
    },
  });
  assert.ok(made.status < 300, JSON.stringify(made.data));
  assert.equal(
    sql(
      "select count(*) from helpdesk.conversation where context::text like '%SECRET%'",
    ).trim(),
    "0",
  );
});

test("requests forged from another site are refused", async () => {
  // What a hostile page could send without a browser preflight: a plain-text
  // body. (The cookie is also SameSite=Strict, so a browser would not attach it.)
  const response = await fetch(
    `${desk}/agent/conversations/${conversationId}/messages`,
    {
      method: "POST",
      headers: {
        cookie: agent.cookie,
        "content-type": "text/plain",
        origin: "https://elsewhere.example",
      },
      body: JSON.stringify({ body: "forged", internal: false }),
    },
  );
  assert.ok(response.status >= 400, `accepted with ${response.status}`);
});
