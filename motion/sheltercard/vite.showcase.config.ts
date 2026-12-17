// Builds the review page for the ShelterCARD motion set (live components plus
// the rendered loops). Output: motion/sheltercard/showcase-dist (not committed).
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here("./showcase"),
  base: "./",
  publicDir: false,
  plugins: [react(), tailwindcss()],
  build: {
    outDir: here("./showcase-dist"),
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
