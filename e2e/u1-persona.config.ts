import { defineConfig } from "@playwright/test";
import persona from "./k1-persona.config";

export default defineConfig({
  ...persona,
  testMatch: ["home-navigation-u1.spec.ts", "mobile-account-layout.spec.ts"],
  outputDir: "../test-results/u1-persona",
  metadata: { u1Lane: "persona" },
});
