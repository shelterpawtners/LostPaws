import { defineConfig } from "@playwright/test";
import j1 from "./j1-local.config";

const publicOnly = process.env.J1_PUBLIC_ONLY === "1";

export default defineConfig({
  ...j1,
  testMatch: [
    ...(j1.testMatch as string[]),
    "home-navigation-u1.spec.ts",
    ...(publicOnly ? ["phase-1-accessibility.spec.ts"] : []),
  ],
  outputDir: publicOnly
    ? "../test-results/u1-public"
    : "../test-results/u1-fixtures",
  metadata: {
    ...j1.metadata,
    u1Lane: publicOnly ? "public" : "intercepted",
  },
});
