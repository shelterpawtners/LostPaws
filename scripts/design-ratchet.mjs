#!/usr/bin/env node
// Design drift ratchet (W2-01, #699). Per-file counts that may only fall.
//
//   node scripts/design-ratchet.mjs            CI mode (npm run check): counts
//       raw colour, font-size and border-radius literals per file under src/
//       (outside src/design) with plain regexes, so it runs anywhere.
//   node scripts/design-ratchet.mjs --detect   also compares `impeccable detect
//       --json src` per-file counts (the stricter DESIGN.md-aware check). The
//       detector is a native binary that is not in CI; it skips with a warning
//       when it cannot run, or fails with DESIGN_RATCHET_REQUIRE=1.
//   --update   lock in lower counts (refuses to raise one unless --force).
//
// Migrate a file, then `--update --detect`, and commit the baseline.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const baselinePath = join(root, "scripts", "design-ratchet-baseline.json");
const launcher = ".claude/skills/impeccable/scripts/impeccable";
const args = new Set(process.argv.slice(2));
const update = args.has("--update");
const force = args.has("--force");
const detect = args.has("--detect");
const require = process.env.DESIGN_RATCHET_REQUIRE === "1";

const patterns = [
  /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\b(?:rgba?|hsla?)\(/g,
  /font-?[sS]ize\s*:\s*["']?-?\d*\.?\d+(?:px|rem|em|pt)\b/g,
  /border-?[rR]adius\s*:\s*["']?(?!0\b)\d*\.?\d+(?:px|rem|em|%)/g,
];

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const rel = relative(root, path).split(sep).join("/");
    if (entry.isDirectory()) {
      if (rel !== "src/design") yield* sources(path);
    } else if (
      [".css", ".ts", ".tsx"].includes(extname(entry.name)) &&
      !/\.test\.tsx?$/.test(entry.name)
    ) {
      yield [path, rel];
    }
  }
}

function countLiterals() {
  const files = {};
  for (const [path, rel] of sources(join(root, "src"))) {
    const text = readFileSync(path, "utf8");
    const n = patterns.reduce(
      (sum, re) => sum + (text.match(re)?.length ?? 0),
      0,
    );
    if (n) files[rel] = n;
  }
  return files;
}

function countDetector() {
  for (const shell of ["sh", "bash"]) {
    const run = spawnSync(shell, [launcher, "detect", "--json", "src"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    if (run.error) continue;
    // Exit 0 = clean, 2 = findings; stdout must be a JSON array either way.
    let findings;
    try {
      findings = JSON.parse(run.stdout);
    } catch {
      return null;
    }
    if (!Array.isArray(findings) || ![0, 2].includes(run.status)) return null;
    const files = {};
    for (const f of findings) {
      const rel = relative(root, f.file).split(sep).join("/");
      files[rel] = (files[rel] ?? 0) + 1;
    }
    return files;
  }
  return null;
}

const wrap = (files) => ({
  total: Object.values(files).reduce((a, b) => a + b, 0),
  files: Object.fromEntries(
    Object.entries(files).sort(([a], [b]) => a.localeCompare(b)),
  ),
});

let baseline = {};
try {
  baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
} catch {
  if (!update) {
    console.error(
      "Missing scripts/design-ratchet-baseline.json; run with --update.",
    );
    process.exit(1);
  }
}

const current = { literals: wrap(countLiterals()) };
if (detect || update) {
  const files = countDetector();
  if (files) current.detector = wrap(files);
  else if (detect && require) {
    console.error(
      "Design ratchet: impeccable detector unavailable (DESIGN_RATCHET_REQUIRE=1).",
    );
    process.exit(1);
  } else if (detect) {
    console.warn(
      "Design ratchet: impeccable detector unavailable here; detector counts skipped.",
    );
  }
}

let failed = false;
for (const [kind, now] of Object.entries(current)) {
  const was = baseline[kind] ?? { total: 0, files: {} };
  const rose = Object.entries(now.files).filter(
    ([file, n]) => n > (was.files[file] ?? 0),
  );
  const lower = Object.entries(was.files).filter(
    ([file, n]) => (now.files[file] ?? 0) < n,
  ).length;
  if (update) {
    if (rose.length && baseline[kind] && !force) {
      console.error(`Refusing to raise the ${kind} baseline (use --force):`);
      for (const [file, n] of rose)
        console.error(`  ${file}: ${was.files[file] ?? 0} -> ${n}`);
      process.exit(1);
    }
    baseline[kind] = now;
    console.log(
      `Design ratchet ${kind} baseline written: ${now.total} in ${Object.keys(now.files).length} files.`,
    );
  } else if (rose.length) {
    failed = true;
    console.error(
      `Design ratchet FAILED (${kind}): new off-token values. Use a token from src/design/tokens.css.`,
    );
    for (const [file, n] of rose)
      console.error(`  ${file}: ${was.files[file] ?? 0} -> ${n}`);
  } else {
    console.log(
      `Design ratchet ${kind}: PASS (${now.total}, baseline ${was.total}${lower ? `; ${lower} file(s) lower, run --update to lock in` : ""}).`,
    );
  }
}
if (update)
  writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + "\n");
process.exit(failed ? 1 : 0);
