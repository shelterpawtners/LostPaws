import { readdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const dbOrigin = "http://127.0.0.1:56321";
const appOrigin = "http://127.0.0.1:5353";
const key = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY;
if (process.env.PLAYWRIGHT_SUPABASE_URL !== dbOrigin || !key) {
  throw new Error("K1 Persona QA requires the verified disposable K1 API.");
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
    throw new Error("Unexpected K1 Persona QA override: " + name);
}
if (
  readdirSync(new URL("../", import.meta.url)).some(
    (name) => /^\.env(?:\.|$)/.test(name) && name !== ".env.example",
  )
)
  throw new Error("K1 Persona QA refuses Vite environment files.");

export default defineConfig({
  testDir: ".",
  testMatch: [
    "phase-2-offer-redemption.spec.ts",
    "persona-access-isolation.spec.ts",
    "phase-1-auth.spec.ts",
    "event-detail.spec.ts",
    "issue-283-offer-channel-persistence.spec.ts",
    "issue-283-media-upload.spec.ts",
  ],
  outputDir: "../test-results/k1-persona",
  workers: 1,
  timeout: 60_000,
  reporter: "line",
  forbidOnly: true,
  use: {
    baseURL: appOrigin,
    serviceWorkers: "block",
    launchOptions: {
      args: ["--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND"],
    },
    proxy: { server: "http://127.0.0.1:54398", bypass: "127.0.0.1" },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5353 --strictPort",
    cwd: "..",
    url: appOrigin,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: dbOrigin,
      VITE_SUPABASE_PUBLISHABLE_KEY: key,
      VITE_GOOGLE_AUTH_ENABLED: "false",
      VITE_FACEBOOK_AUTH_ENABLED: "false",
      VITE_ADMIN_QA_MODE_ENABLED: "false",
    },
  },
});
