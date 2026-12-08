import { readdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const dbOrigin = "http://127.0.0.1:57321";
const appOrigin = "http://127.0.0.1:5373";
// The two lanes create immutable onboarding drafts for a shared seeded user.
// Run them against separate fresh replays of the disposable database.
const regressions = process.env.M3_MARKETPLACE_REGRESSIONS === "1";
const key = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY;
if (process.env.PLAYWRIGHT_SUPABASE_URL !== dbOrigin || !key)
  throw new Error("M3 requires the verified disposable database on loopback.");
for (const name of [
  "PLAYWRIGHT_BASE_URL",
  "PLAYWRIGHT_SKIP_WEBSERVER",
  "PLAYWRIGHT_HOSTED_QA",
  "PW_TEST_REUSE_CONTEXT",
  "PW_TEST_CONNECT_WS_ENDPOINT",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
]) {
  if (process.env[name]) throw new Error("Unexpected M3 override: " + name);
}
if (
  readdirSync(new URL("../", import.meta.url)).some(
    (name) => /^\.env(?:\.|$)/.test(name) && name !== ".env.example",
  )
)
  throw new Error("M3 refuses Vite environment files.");

export default defineConfig({
  testDir: ".",
  testMatch: regressions
    ? [
        "phase-2-offer-redemption.spec.ts",
        "phase-2-partner-onboarding.spec.ts",
        "event-detail.spec.ts",
      ]
    : "m3-partner-profile.spec.ts",
  outputDir: regressions
    ? "../test-results/m3-regressions"
    : "../test-results/m3",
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
    proxy: { server: "http://127.0.0.1:57398", bypass: "127.0.0.1" },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5373 --strictPort",
    cwd: "..",
    url: appOrigin,
    reuseExistingServer: false,
    env: {
      M3_DISPOSABLE_SERVICE_KEY: "",
      VITE_SUPABASE_URL: dbOrigin,
      VITE_SUPABASE_PUBLISHABLE_KEY: key,
      VITE_GOOGLE_AUTH_ENABLED: "false",
      VITE_FACEBOOK_AUTH_ENABLED: "false",
      VITE_ADMIN_QA_MODE_ENABLED: "false",
    },
  },
});
