#!/usr/bin/env node
// W-043: flag copy for review without changing naming or claims policy.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import typescript from "prettier/plugins/typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const terms = /\b(?:PawsPort|PetBiz|vendor|savings)\b/gi;
const copyFields =
  /^(?:alt|aria-label|aria-description|caption|content|description|heading|label|lead|message|placeholder|subtitle|summary|text|title)$/i;
let findings = 0;

function report(file, text, firstLine) {
  for (const match of text.matchAll(terms)) {
    const line = firstLine + text.slice(0, match.index).split("\n").length - 1;
    console.log(`${file}:${line}: ${match[0]}`);
    findings++;
  }
}

function scanSource(file, source) {
  // Use the same TS/JSX parser as the repository's formatting check.
  const ast = typescript.parsers.typescript.parse(source, {});

  function visit(node, context) {
    if (node.type === "JSXText") {
      report(file, node.raw, node.loc.start.line);
    } else if (
      node.type === "TemplateElement" ||
      (node.type === "Literal" && typeof node.value === "string")
    ) {
      const text =
        node.type === "TemplateElement"
          ? node.value.raw
          : node.raw.slice(1, -1);
      const field = context.key?.name ?? context.key?.value;
      const likelyCopy =
        context.type === "JSXAttribute"
          ? copyFields.test(context.name.name)
          : context.type === "JSXElement" ||
            context.type === "JSXFragment" ||
            copyFields.test(field ?? "") ||
            /\s/.test(text.trim());
      if (likelyCopy) report(file, text, node.loc.start.line);
    }

    // These expression wrappers preserve the surrounding copy context.
    const childContext = ["JSXExpressionContainer", "TemplateLiteral"].includes(
      node.type,
    )
      ? context
      : node;
    for (const [key, value] of Object.entries(node)) {
      if (key === "comments" || key === "tokens") continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child?.type) visit(child, childContext);
      }
    }
  }

  visit(ast, ast);
}

const sourceRoot = join(root, "src");
const files = readdirSync(sourceRoot, { recursive: true, withFileTypes: true })
  .filter(
    (entry) =>
      entry.isFile() &&
      /\.[jt]sx?$/.test(entry.name) &&
      !/\.(?:test|spec|d)\.[jt]sx?$/.test(entry.name),
  )
  .map((entry) => join(entry.parentPath, entry.name))
  .sort();

for (const path of files) {
  const file = relative(root, path).split(sep).join("/");
  scanSource(file, readFileSync(path, "utf8"));
}

const html = readFileSync(join(root, "index.html"), "utf8");
for (const match of html.matchAll(
  /<title\b[^>]*>([^<]*)<\/title>|<meta\b[^>]*?\bcontent\s*=\s*(["'])(.*?)\2/gis,
)) {
  const copy = match[1] ?? match[3];
  const start = match.index + match[0].lastIndexOf(copy);
  report("index.html", copy, html.slice(0, start).split("\n").length);
}

console.log(`Vocabulary review: ${findings} candidate matches (report only).`);
