#!/usr/bin/env node
// Design drift ratchet (W2-01, #699). Runs `impeccable detect --json src`,
// counts findings per file and fails when any file's count rises above
// scripts/design-ratchet-baseline.json. Counts may only fall: migrate a file,
// then run `node scripts/design-ratchet.mjs --update` to lock the lower count.
// `--update` refuses to raise a count unless `--force` is given.
//
// The detector is a native binary the launcher fetches and verifies. When it
// cannot run (no sh, no binary, no network) the check prints a warning and
// passes locally; set DESIGN_RATCHET_REQUIRE=1 to make that a failure.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const baselinePath = join(root, "scripts", "design-ratchet-baseline.json");
const launcher = ".claude/skills/impeccable/scripts/impeccable";
const update = process.argv.includes("--update");
const force = process.argv.includes("--force");
const require = process.env.DESIGN_RATCHET_REQUIRE === "1";

function unavailable(reason) {
  const message = `Design ratchet skipped: ${reason}`;
  if (require) {
    console.error(`${message} (DESIGN_RATCHET_REQUIRE=1)`);
    process.exit(1);
  }
  console.warn(message);
  process.exit(0);
}

let findings;
for (const shell of ["sh", "bash"]) {
  const run = spawnSync(shell, [launcher, "detect", "--json", "src"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.error) continue;
  // Exit 0 = clean, 2 = findings. Anything else, or non-JSON, is a launcher failure.
  if (run.status !== 0 && run.status !== 2) {
    unavailable(
      `detector exited ${run.status}: ${run.stderr.trim().split("\n")[0]}`,
    );
  }
  try {
    findings = JSON.parse(run.stdout || "[]");
  } catch {
    unavailable("detector did not return JSON");
  }
  break;
}
if (!findings) unavailable("no sh or bash to run the impeccable launcher");

const counts = {};
for (const f of findings) {
  const rel = relative(root, f.file).split(sep).join("/");
  counts[rel] = (counts[rel] ?? 0) + 1;
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
const sorted = Object.fromEntries(
  Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)),
);

let baseline = { total: 0, files: {} };
let fresh = false;
try {
  baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
} catch {
  fresh = true;
  if (!update) {
    console.error(
      "Missing scripts/design-ratchet-baseline.json; run with --update.",
    );
    process.exit(1);
  }
}

const rose = Object.entries(sorted).filter(
  ([file, n]) => n > (baseline.files[file] ?? 0),
);
const fell = Object.entries(baseline.files).filter(
  ([file, n]) => (sorted[file] ?? 0) < n,
);

if (update) {
  if (rose.length && !force && !fresh) {
    console.error("Refusing to raise the baseline (use --force):");
    for (const [file, n] of rose)
      console.error(`  ${file}: ${baseline.files[file] ?? 0} -> ${n}`);
    process.exit(1);
  }
  writeFileSync(
    baselinePath,
    JSON.stringify({ total, files: sorted }, null, 2) + "\n",
  );
  console.log(
    `Design ratchet baseline written: ${total} findings in ${Object.keys(sorted).length} files.`,
  );
  process.exit(0);
}

if (rose.length) {
  console.error(
    "Design ratchet FAILED: new off-token values (see `impeccable detect src/<file>`):",
  );
  for (const [file, n] of rose) {
    console.error(`  ${file}: ${baseline.files[file] ?? 0} -> ${n}`);
  }
  console.error(
    "Use a token from src/design/tokens.css instead of a new literal.",
  );
  process.exit(1);
}
console.log(
  `Design ratchet: PASS (${total} findings, baseline ${baseline.total}${fell.length ? `, ${fell.length} file(s) lower: run --update to lock it in` : ""}).`,
);
