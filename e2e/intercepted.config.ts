import { defineConfig, devices } from "@playwright/test";
import {
  APP_ORIGIN,
  assertIsolatedEnvironment,
  MOCK_KEY,
  MOCK_ORIGIN,
} from "./helpers/intercepted-backend";

// Run with: npx playwright test -c e2e/intercepted.config.ts
// Deliberately independent of playwright.config.ts, which allows hosted base
// URLs and reusing whatever server is already running.
assertIsolatedEnvironment(process.env);

const { hostname, port } = new URL(APP_ORIGIN);

export default defineConfig({
  testDir: ".",
  testMatch: [
    "issue-327-form-submit-guards.spec.ts",
    "directory-claims.spec.ts",
    "directory-shelters-rescues.spec.ts",
    "if05-eligibility.spec.ts",
    "issue-310-vendor-follow-ups.spec.ts",
    "issue-310-a11y-passport.spec.ts",
    "db1b-passport-lifecycle.spec.ts",
    "offer-history.spec.ts",
    "business-catalog.spec.ts",
    "structured-offer.spec.ts",
    "event-field-help.spec.ts",
    "redemption-entry.spec.ts",
    "counter-redemption-phone.spec.ts",
    "claim-recovery.spec.ts",
    "r4-responsive-layout.spec.ts",
    "r5-responsive-evidence.spec.ts",
    "support-keyboard.spec.ts",
    "directory-phase-a.spec.ts",
    "marketplace-premium.spec.ts",
    "royal-oak-locals.spec.ts",
    "community-template.spec.ts",
    "dashboard-focus-sweep.spec.ts",
    "saver-home.spec.ts",
    "change-password.spec.ts",
    "pawsport-book.spec.ts",
    "shelter-onboarding.spec.ts",
    "persona-demo-tour.spec.ts",
    "guardian-signup.spec.ts",
    "partner-type-tiles.spec.ts",
    "sheltercard-book.spec.ts",
    "sheltercard-card.spec.ts",
    "sheltercard-public.spec.ts",
    "home-polish.spec.ts",
    "giveback-builder.spec.ts",
    "giveback-guardian.spec.ts",
    "giveback-placement.spec.ts",
    "shelter-adoptions.spec.ts",
    "admin-login-redirect.spec.ts",
    "dashboard-adopted-out-offer-activity.spec.ts",
    "a11y-public-routes.spec.ts",
    "r252-request-queues.spec.ts",
    "r252-claim-review.spec.ts",
    "business-approval.spec.ts",
    "adoption-queue.spec.ts",
    "crm-workspace.spec.ts",
    "shop-addresses.spec.ts",
    "persona-landing-cta-smoke.spec.ts",
    "marketplace-certified-locked.spec.ts",
  ],
  outputDir: "../test-results",
  forbidOnly: Boolean(process.env.CI),
  reporter: "line",
  metadata: { interceptedBackend: true },
  use: {
    baseURL: APP_ORIGIN,
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run dev -- --host ${hostname} --port ${port} --strictPort`,
    cwd: "..",
    url: APP_ORIGIN,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: MOCK_ORIGIN,
      VITE_SUPABASE_PUBLISHABLE_KEY: MOCK_KEY,
      VITE_ADMIN_QA_MODE_ENABLED: "false",
    },
  },
});
