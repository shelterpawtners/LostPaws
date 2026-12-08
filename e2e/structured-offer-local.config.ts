import { readdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const appOrigin = "http://127.0.0.1:5366";
const backend = "http://127.0.0.1:56821";
const key = process.env.STRUCTURED_OFFER_LOCAL_PUBLIC_KEY;
if (
  process.env.STRUCTURED_OFFER_LOCAL_URL !== backend ||
  !key ||
  !process.env.STRUCTURED_OFFER_LOCAL_FIXTURE_KEY
) {
  throw new Error(
    "The offer smoke requires its disposable loopback Supabase stack.",
  );
}
for (const name of [
  "PLAYWRIGHT_BASE_URL",
  "PLAYWRIGHT_SKIP_WEBSERVER",
  "PLAYWRIGHT_HOSTED_QA",
  "PW_TEST_REUSE_CONTEXT",
  "PW_TEST_CONNECT_WS_ENDPOINT",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
]) {
  if (process.env[name])
    throw new Error(`Unexpected app or backend override ${name}`);
}
if (
  readdirSync(new URL("../", import.meta.url)).some(
    (name) => /^\.env(?:\.|$)/.test(name) && name !== ".env.example",
  )
) {
  throw new Error("This smoke refuses local Vite environment files.");
}

// The regression specs also use this verified loopback backend.
if (
  (process.env.PLAYWRIGHT_SUPABASE_URL &&
    process.env.PLAYWRIGHT_SUPABASE_URL !== backend) ||
  (process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY &&
    process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY !== key)
) {
  throw new Error("Unexpected regression backend override.");
}
process.env.PLAYWRIGHT_SUPABASE_URL = backend;
process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY = key;

export default defineConfig({
  testDir: ".",
  testMatch: [
    "structured-offer-local.spec.ts",
    "phase-2-offer-redemption.spec.ts",
    "issue-283-offer-channel-persistence.spec.ts",
  ],
  outputDir: "../test-results/structured-offer-local",
  workers: 1,
  timeout: 90_000,
  reporter: "line",
  use: {
    baseURL: appOrigin,
    serviceWorkers: "block",
    launchOptions: {
      args: ["--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND"],
    },
  },
  projects: [390, 768, 1280].map((width) => ({
    name: `chromium-${width}`,
    use: { ...devices["Desktop Chrome"], viewport: { width, height: 950 } },
  })),
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5366 --strictPort",
    cwd: "..",
    url: appOrigin,
    reuseExistingServer: false,
    env: {
      STRUCTURED_OFFER_LOCAL_FIXTURE_KEY: "",
      VITE_SUPABASE_URL: backend,
      VITE_SUPABASE_PUBLISHABLE_KEY: key,
      VITE_GOOGLE_AUTH_ENABLED: "false",
      VITE_FACEBOOK_AUTH_ENABLED: "false",
      VITE_ADMIN_QA_MODE_ENABLED: "false",
    },
  },
});
