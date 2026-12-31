import { readdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Use the same disposable Supabase stack as structured-offer-local.
const journeyAppOrigin = "http://127.0.0.1:5366";
const journeyBackend = "http://127.0.0.1:56821";
const publicKey = process.env.STRUCTURED_OFFER_LOCAL_PUBLIC_KEY;
if (
  process.env.STRUCTURED_OFFER_LOCAL_URL !== journeyBackend ||
  !publicKey ||
  !process.env.STRUCTURED_OFFER_LOCAL_FIXTURE_KEY
) {
  throw new Error(
    "Journey QA requires the disposable loopback Supabase stack.",
  );
}
for (const name of [
  "PLAYWRIGHT_BASE_URL",
  "PLAYWRIGHT_SKIP_WEBSERVER",
  "PLAYWRIGHT_HOSTED_QA",
  "PLAYWRIGHT_SUPABASE_URL",
  "PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY",
  "PW_TEST_REUSE_CONTEXT",
  "PW_TEST_CONNECT_WS_ENDPOINT",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
]) {
  if (process.env[name]) throw new Error(`Unexpected journey override ${name}`);
}
if (
  readdirSync(new URL("../", import.meta.url)).some(
    (name) => /^\.env(?:\.|$)/.test(name) && name !== ".env.example",
  )
) {
  throw new Error("Journey QA refuses local Vite environment files.");
}

export default defineConfig({
  testDir: "journeys",
  outputDir: "../test-results/journeys-local",
  workers: 1,
  timeout: 90_000,
  reporter: "line",
  // JOURNEY_PLEDGES=on turns on the app's pledge flag and the database switch.
  metadata: {
    disposableJourneys: true,
    pledges: process.env.JOURNEY_PLEDGES ?? "off",
    // JOURNEY_DIRECTORY=on also tries the pet directory and direct offers.
    directory: process.env.JOURNEY_DIRECTORY ?? "off",
  },
  use: {
    baseURL: journeyAppOrigin,
    serviceWorkers: "block",
    launchOptions: {
      // Set where the installed Chromium does not match this Playwright version.
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
      args: ["--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND"],
    },
  },
  projects: [390, 1280].map((width) => ({
    name: `chromium-${width}`,
    use: { ...devices["Desktop Chrome"], viewport: { width, height: 950 } },
  })),
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5366 --strictPort",
    cwd: "..",
    url: journeyAppOrigin,
    reuseExistingServer: false,
    env: {
      STRUCTURED_OFFER_LOCAL_FIXTURE_KEY: "",
      VITE_SUPABASE_URL: journeyBackend,
      VITE_SUPABASE_PUBLISHABLE_KEY: publicKey,
      VITE_GOOGLE_AUTH_ENABLED: "false",
      VITE_FACEBOOK_AUTH_ENABLED: "false",
      VITE_ADMIN_QA_MODE_ENABLED: "false",
      // Shows the shelter's email buttons. No sender runs on this stack, so
      // full-journey.spec.ts takes the queued link instead of an email.
      VITE_ADOPTION_EMAIL_INVITES_ENABLED: "true",
      VITE_GIVING_COMMITMENTS_ENABLED: process.env.JOURNEY_PLEDGES
        ? "true"
        : "false",
    },
  },
});
