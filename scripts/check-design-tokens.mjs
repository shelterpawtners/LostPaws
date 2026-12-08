#!/usr/bin/env node
// Design-token ratchet (R5, #442 CB2). Counts raw design values written
// outside the token system (`src/design/**`) and fails only when a count
// rises above the recorded baseline. Page migrations (X1–X3) bring the
// counts down; run with `--update` to lower the baseline after they do.
//
// Counted in src/**/*.{css,ts,tsx} (tests excluded):
//   colour     hex (#abc, #aabbcc, #aabbccdd), rgb()/rgba(), hsl()/hsla()
//   font-size  a font-size with a literal length instead of var(--text-*)
//   radius     a border-radius with a literal length instead of var(--radius-*)
// Literal 0 values, `inherit` and var()/calc() built on tokens are not counted.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const baselinePath = join(root, "scripts", "design-token-baseline.json");
const update = process.argv.includes("--update");

const patterns = {
  colour:
    /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\b(?:rgba?|hsla?)\(/g,
  "font-size": /font-?[sS]ize\s*:\s*["']?-?\d*\.?\d+(?:px|rem|em|pt)\b/g,
  radius: /border-?[rR]adius\s*:\s*["']?(?!0\b)\d*\.?\d+(?:px|rem|em|%)/g,
};

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const rel = relative(root, path).split(sep).join("/");
    if (entry.isDirectory()) {
      if (rel === "src/design") continue;
      yield* files(path);
    } else if (
      [".css", ".ts", ".tsx"].includes(extname(entry.name)) &&
      !/\.test\.tsx?$/.test(entry.name)
    ) {
      yield [path, rel];
    }
  }
}

const totals = Object.fromEntries(Object.keys(patterns).map((k) => [k, 0]));
const byFile = [];
for (const [path, rel] of files(join(root, "src"))) {
  const text = readFileSync(path, "utf8");
  const counts = {};
  let sum = 0;
  for (const [kind, re] of Object.entries(patterns)) {
    const n = text.match(re)?.length ?? 0;
    counts[kind] = n;
    totals[kind] += n;
    sum += n;
  }
  if (sum) byFile.push({ rel, sum, counts });
}

if (update) {
  writeFileSync(baselinePath, JSON.stringify(totals, null, 2) + "\n");
  console.log("Design-token baseline updated:", totals);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
let failed = false;
for (const [kind, n] of Object.entries(totals)) {
  const allowed = baseline[kind] ?? 0;
  if (n > allowed) {
    failed = true;
    console.error(
      `Design tokens: ${kind} raw values rose to ${n} (baseline ${allowed}). Use a token from src/design/tokens.css.`,
    );
  } else if (n < allowed) {
    console.log(
      `Design tokens: ${kind} fell to ${n} (baseline ${allowed}). Run \`npm run design-tokens:update\` to lock it in.`,
    );
  }
}
if (failed) {
  console.error("Top files:");
  for (const f of byFile.sort((a, b) => b.sum - a.sum).slice(0, 10))
    console.error(`  ${f.sum}\t${f.rel}`);
  process.exit(1);
}
console.log(
  `Design tokens: PASS (colour ${totals.colour}, font-size ${totals["font-size"]}, radius ${totals.radius})`,
);
