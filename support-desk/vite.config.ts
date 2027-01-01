import { resolve } from "node:path";
export default {
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: ["index", "desk"].map((page) =>
        resolve(import.meta.dirname, "web", `${page}.html`),
      ),
    },
  },
};
