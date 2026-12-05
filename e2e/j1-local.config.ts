import { readdirSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import intercepted from "./intercepted.config";
import { MOCK_KEY, MOCK_ORIGIN } from "./helpers/intercepted-backend";

// Opt-in local runner. In addition to fixture interception, Chromium has no
// usable external proxy. Only the two reserved loopback origins bypass it.
const publicOnly = process.env.J1_PUBLIC_ONLY === "1";
const rootFiles = readdirSync(new URL("../", import.meta.url));
if (
  rootFiles.some(
    (name) => /^\.env(?:\.|$)/.test(name) && name !== ".env.example",
  )
) {
  throw new Error("J1 QA requires a checkout without Vite environment files.");
}

export default defineConfig({
  ...intercepted,
  testMatch: publicOnly
    ? [
        "rave-shelter-mission.spec.ts",
        "issue-125-rave-lostpaws-mobile.spec.ts",
        "track3-learn-hero-vendor.spec.ts",
        "site-hygiene.spec.ts",
        "seven-star-shelters.spec.ts",
        "store.spec.ts",
      ]
    : ["marketplace-j1.spec.ts", ...(intercepted.testMatch as string[])],
  outputDir: publicOnly
    ? "../test-results/j1-public"
    : "../test-results/j1-intercepted",
  timeout: 60_000,
  use: {
    ...intercepted.use,
    launchOptions: {
      args: [
        "--host-resolver-rules=EXCLUDE 127.0.0.1, EXCLUDE localhost, MAP * ~NOTFOUND",
      ],
    },
    proxy: { server: "http://127.0.0.1:54398", bypass: "127.0.0.1,localhost" },
  },
  webServer: {
    ...intercepted.webServer!,
    env: {
      VITE_SUPABASE_URL: publicOnly ? "" : MOCK_ORIGIN,
      VITE_SUPABASE_PUBLISHABLE_KEY: publicOnly ? "" : MOCK_KEY,
      VITE_GOOGLE_AUTH_ENABLED: publicOnly ? "false" : "true",
      VITE_FACEBOOK_AUTH_ENABLED: "false",
      VITE_ADMIN_QA_MODE_ENABLED: "false",
    },
  },
});
