#!/usr/bin/env node
// Bundle budget (CB19, #442). Run after `npm run build`. Fails when the
// entry script that every visitor downloads grows past its gzip budget, so
// new route code keeps going into lazy chunks (src/lib/lazy-page.tsx).
// Raise the budget only on purpose, in the same PR as the reason.
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ENTRY_GZIP_BUDGET_KB = 190; // 178.8 KB at integration fa9b37d
const CHUNK_GZIP_BUDGET_KB = 40; // largest route chunk was 11.5 KB

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const html = readFileSync(join(dist, "index.html"), "utf8");
const entry = html.match(
  /<script[^>]+src="\/?(?:[^"]*\/)?(assets\/[^"]+\.js)"/,
)?.[1];
if (!entry)
  throw new Error(
    "No entry script in dist/index.html; run npm run build first.",
  );
const kb = (file) => gzipSync(readFileSync(join(dist, file))).length / 1024;

let failed = false;
const entryKb = kb(entry);
if (entryKb > ENTRY_GZIP_BUDGET_KB) {
  failed = true;
  console.error(
    `Bundle: entry ${entry} is ${entryKb.toFixed(1)} KB gzip (budget ${ENTRY_GZIP_BUDGET_KB} KB). Load the new page with lazyPage().`,
  );
}
for (const file of readdirSync(join(dist, "assets"))) {
  if (!file.endsWith(".js") || `assets/${file}` === entry) continue;
  const size = kb(`assets/${file}`);
  if (size > CHUNK_GZIP_BUDGET_KB) {
    failed = true;
    console.error(
      `Bundle: chunk ${file} is ${size.toFixed(1)} KB gzip (budget ${CHUNK_GZIP_BUDGET_KB} KB).`,
    );
  }
}
if (failed) process.exit(1);
console.log(
  `Bundle: PASS (entry ${entryKb.toFixed(1)} KB gzip, budget ${ENTRY_GZIP_BUDGET_KB} KB)`,
);
