#!/usr/bin/env node
// D-053 (2026-12-17): ShelterCARD replaces Passport, Pet Passport, PawsPort, petport and Stamp
// in user-facing text. Ratchet: per-file counts in scripts/retired-terms-baseline.json may only
// go down. New files and increases fail. DB/RPC/storage identifiers (single tokens such as
// pawsport_records, route paths, bucket names) are not user text and are never counted.
// Usage: node scripts/check-retired-terms.mjs [--update]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import typescript from "prettier/plugins/typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const baselinePath = join(root, "scripts/retired-terms-baseline.json");
const terms = /\b(?:passports?|pawsports?|petports?|stamps?)\b/gi;
const copyFields =
  /^(?:alt|aria-label|aria-description|caption|content|description|heading|label|lead|message|placeholder|subtitle|summary|text|title)$/i;
// Identifier-like tokens that may sit inside copy (code names, routes, anchors).
const identifiers = /[\w./#:-]*(?:pawsport|petport|passport)[\w./#:-]*/gi;
const counts = {};

function count(file, raw) {
  // Whole-token identifiers (snake_case, paths, anchors) are allowlisted; prose words are not.
  // Sentence punctuation after a word ("your Passport.", "Passport:") does not make it an identifier.
  const text = raw.replace(identifiers, (m) =>
    /[_/#.:-]/.test(m.replace(/[.:-]+$/, "")) ? " " : m,
  );
  const n = [...text.matchAll(terms)].length;
  if (n) counts[file] = (counts[file] ?? 0) + n;
}

function visit(file, node, context) {
  if (node.type === "JSXText") count(file, node.raw);
  else if (
    node.type === "TemplateElement" ||
    (node.type === "Literal" && typeof node.value === "string")
  ) {
    const text =
      node.type === "TemplateElement" ? node.value.raw : node.raw.slice(1, -1);
    const field = context.key?.name ?? context.key?.value;
    const likelyCopy =
      context.type === "JSXAttribute"
        ? copyFields.test(context.name.name)
        : context.type === "JSXElement" ||
          context.type === "JSXFragment" ||
          copyFields.test(field ?? "") ||
          /\s/.test(text.trim());
    if (likelyCopy) count(file, text);
  }
  const childContext = ["JSXExpressionContainer", "TemplateLiteral"].includes(
    node.type,
  )
    ? context
    : node;
  for (const [key, value] of Object.entries(node)) {
    if (key === "comments" || key === "tokens") continue;
    for (const child of Array.isArray(value) ? value : [value])
      if (child?.type) visit(file, child, childContext);
  }
}

const sourceRoot = join(root, "src");
const files = readdirSync(sourceRoot, { recursive: true, withFileTypes: true })
  .filter(
    (e) =>
      e.isFile() &&
      /\.[jt]sx?$/.test(e.name) &&
      !/\.(?:test|spec|d)\.[jt]sx?$/.test(e.name),
  )
  .map((e) => join(e.parentPath, e.name))
  .sort();
for (const path of files) {
  const file = relative(root, path).split(sep).join("/");
  const ast = typescript.parsers.typescript.parse(
    readFileSync(path, "utf8"),
    {},
  );
  visit(file, ast, ast);
}

if (process.argv.includes("--update")) {
  writeFileSync(baselinePath, JSON.stringify(counts, null, 2) + "\n");
  console.log(`Baseline written: ${Object.keys(counts).length} files.`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
let failures = 0;
for (const [file, n] of Object.entries(counts)) {
  const allowed = baseline[file] ?? 0;
  if (n > allowed) {
    console.error(
      `${file}: ${n} retired term(s), baseline ${allowed}. Use ShelterCARD / pet profile (docs/DECISIONS.md D-053).`,
    );
    failures++;
  }
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
const fixed = Object.keys(baseline).filter(
  (f) => (counts[f] ?? 0) < baseline[f],
);
if (fixed.length)
  console.log(
    `Ratchet: ${fixed.length} file(s) improved; run "npm run terms:update" to lock it in.`,
  );
if (failures) process.exitCode = 1;
else console.log(`Retired terms: PASS (${total} baselined hits).`);
