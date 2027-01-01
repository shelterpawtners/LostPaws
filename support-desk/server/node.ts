// Local proof server: the built test screens plus the helpdesk on one address,
// with the site's own security headers. Stand-ins for email and AI.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { buildDesk } from "./desk.ts";
import type { Mail } from "./email.ts";

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const port = Number(process.env.PORT ?? 4180);
const supabaseUrl = env("SUPABASE_URL");
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(supabaseUrl)) {
  throw new Error("the proof server only runs against a local Supabase");
}
const auth = createClient(supabaseUrl, env("SUPABASE_ANON_KEY"), {
  auth: { persistSession: false },
}).auth;

// A throwaway signing key stands in for the sender domain's public DKIM record.
const testKey = process.env.HELPDESK_TEST_DKIM_PUBLIC;

export const outbox: Mail[] = [];
const desk = buildDesk({
  pool: new pg.Pool({ connectionString: env("HELPDESK_DATABASE_URL"), max: 5 }),
  getUser: async (token) => (await auth.getUser(token)).data.user,
  send: async (mail) => void outbox.push(mail),
  ai: { provider: "stand-in" },
  siteUrl: `http://127.0.0.1:${port}`,
  inboundSecret: env("HELPDESK_INBOUND_SECRET"),
  jobsSecret: env("HELPDESK_JOBS_SECRET"),
  replyDomain: "support.example.test",
  dnsResolver: testKey
    ? async (name: string) => {
        if (name === "proof._domainkey.example.test")
          return [[`v=DKIM1; k=rsa; p=${testKey}`]];
        throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
      }
    : undefined,
});

const root = join(import.meta.dirname, "..", "dist");
const site = JSON.parse(
  await readFile(join(import.meta.dirname, "..", "..", "vercel.json"), "utf8"),
);
const headers: Record<string, string> = Object.fromEntries(
  (site.headers ?? [])
    .flatMap((rule: any) => rule.headers)
    .map((h: any) => [h.key.toLowerCase(), h.value]),
);
delete headers["strict-transport-security"];
// For a local run only: allow the local Auth server. The one change the live
// site would need is inline styles; STRICT_STYLES shows what breaks without it.
headers["content-security-policy"] = headers["content-security-policy"]
  .replace("connect-src 'self'", `connect-src 'self' ${supabaseUrl}`)
  .replace("upgrade-insecure-requests", "");
if (!process.env.STRICT_STYLES) {
  headers["content-security-policy"] = headers[
    "content-security-policy"
  ].replace("style-src 'self'", "style-src 'self' 'unsafe-inline'");
}

const types: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  try {
    // FORWARD_TO sends the same address on to the helpdesk running elsewhere
    // (the Edge Function), which is how the live site would reach it.
    const forwardTo = process.env.FORWARD_TO;
    if (url.pathname.startsWith("/api/helpdesk/")) {
      const body =
        req.method === "GET" || req.method === "HEAD"
          ? undefined
          : Readable.toWeb(req);
      const init = {
        method: req.method,
        headers: req.headers as HeadersInit,
        body,
        duplex: "half",
      } as RequestInit;
      const response = forwardTo
        ? await fetch(
            forwardTo + url.pathname.slice("/api/helpdesk".length) + url.search,
            init,
          )
        : await desk.handler(new Request(url, init));
      const out = Object.fromEntries(response.headers);
      // fetch has already unpacked a forwarded body.
      if (forwardTo) {
        delete out["content-encoding"];
        delete out["content-length"];
        delete out["transfer-encoding"];
      }
      res.writeHead(response.status, out);
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (url.pathname === "/__outbox") {
      if (req.method === "POST") {
        let sent = "";
        for await (const chunk of req) sent += chunk;
        outbox.push(JSON.parse(sent));
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(outbox));
      return;
    }
    const path = normalize(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = await readFile(join(root, path));
    res.writeHead(200, {
      ...headers,
      "content-type": types[extname(path)] ?? "application/octet-stream",
    });
    res.end(file);
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    if (!missing) console.error(error);
    res.writeHead(missing ? 404 : 500).end();
  }
}).listen(port, "127.0.0.1", () =>
  console.log(`support desk proof on http://127.0.0.1:${port}`),
);
