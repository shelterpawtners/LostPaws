#!/usr/bin/env node
// Fails when a retired brand tagline reappears (owner decision D-047, 2026-12-08).
// Scans text files in src/, public/ and docs/, except docs/archive/ and docs/DECISIONS.md,
// which keep the historical record. Matching ignores case, line breaks, inline markup
// between words, and straight versus curly apostrophes.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const retired = [
  "You don't have to donate. Just participate.",
  "Reward Adoption. Change Lives. Save Together.",
  "Rave with purpose. Browse with impact.",
  "Rave with purpose. Shop with impact.",
  "Deals for ravers",
  "Rewarding Adoption. Everyone Saves.",
];
const excluded = new Set([
  "docs/archive",
  "docs/DECISIONS.md",
  "scripts/check-retired-taglines.mjs",
  // Outlined artwork with the superseded line; unused, awaiting regenerated art.
  "public/brand/sp/sp-lockup-horizontal-dark-tagline-outlined.svg",
  "public/brand/sp/sp-lockup-horizontal-light-tagline-outlined.svg",
]);
const textExtensions = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".css",
  ".html",
  ".svg",
  ".md",
  ".mdx",
  ".json",
  ".txt",
  ".yaml",
  ".yml",
  ".webmanifest",
  ".xml",
]);

// Between words allow whitespace, tags such as <span>, and JSX expressions such as {" "}.
const gap = String.raw`(?:\s|<[^>]{0,200}>|\{[^}]{0,20}\})+`;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = retired.map((line) => ({
  line,
  re: new RegExp(
    line
      .split(/\s+/)
      .map((word) => escape(word).replace(/'/g, "['’]"))
      .join(gap),
    "i",
  ),
}));

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(root, full).split(sep).join("/");
    if (excluded.has(rel)) continue;
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (textExtensions.has(extname(name).toLowerCase()))
      yield { full, rel };
  }
}

let failures = 0;
for (const top of ["src", "public", "docs"]) {
  for (const { full, rel } of walk(join(root, top))) {
    const text = readFileSync(full, "utf8");
    for (const { line, re } of patterns) {
      const match = re.exec(text);
      if (!match) continue;
      const lineNo = text.slice(0, match.index).split("\n").length;
      console.error(
        `${rel}:${lineNo}: retired tagline "${line}" (see docs/DECISIONS.md D-047)`,
      );
      failures++;
    }
  }
}
if (failures) process.exitCode = 1;
else console.log("Retired taglines: PASS");
