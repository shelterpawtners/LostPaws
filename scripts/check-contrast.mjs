#!/usr/bin/env node
// Readable Text Rule (DESIGN.md): every declared text-on-background pair must
// meet its contrast floor. Colors come from the design tokens and legacy root.
// Pairs come from src/design/contrast-pairs.json. Unknown colors and ratios
// below the declared floor fail the check.
import { readFileSync } from "node:fs";

const tokensCss = readFileSync(
  new URL("../src/design/tokens.css", import.meta.url),
  "utf8",
);
const { pairs } = JSON.parse(
  readFileSync(
    new URL("../src/design/contrast-pairs.json", import.meta.url),
    "utf8",
  ),
);

const tokens = new Map();
for (const m of tokensCss.matchAll(
  /--color-([a-z0-9-]+):\s*(#[0-9a-f]{3,8})\b/gi,
)) {
  tokens.set(m[1].toLowerCase(), m[2].toLowerCase());
}

const legacyRoot = readFileSync(
  new URL("../src/styles.css", import.meta.url),
  "utf8",
).match(/:root\s*\{([^}]*)\}/)?.[1];
for (const [name, declaration] of [
  ["legacy-page", /^\s*background:\s*(#(?:[0-9a-f]{3}|[0-9a-f]{6}));/im],
  ["legacy-muted", /^\s*--muted:\s*(#(?:[0-9a-f]{3}|[0-9a-f]{6}));/im],
]) {
  const color = legacyRoot?.match(declaration)?.[1];
  if (color) tokens.set(name, color);
}

function luminance(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const channels = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

let failures = 0;
for (const { use, fg, bg, min } of pairs) {
  const f = tokens.get(fg);
  const b = tokens.get(bg);
  if (!f || !b) {
    console.error(
      `Contrast: "${use}" names an unknown token (${!f ? fg : bg})`,
    );
    failures++;
    continue;
  }
  const ratio = contrast(f, b);
  if (ratio + 1e-9 < min) {
    console.error(
      `Contrast: "${use}" ${fg} ${f} on ${bg} ${b} is ${ratio.toFixed(2)}:1, needs ${min}:1`,
    );
    failures++;
  }
}
// W-041: onboarding stylesheets. A rule that sets both a token text colour and
// a token background must use a pair declared above, so new onboarding
// pairings cannot skip the Readable Text Rule.
const declared = new Set(pairs.map(({ fg, bg }) => `${fg}|${bg}`));
const onboardingCss = [
  "guardian-onboarding.css",
  "partner-onboarding.css",
  "shelter-onboarding.css",
];
let onboardingPairs = 0;
for (const file of onboardingCss) {
  const css = readFileSync(
    new URL(`../src/components/${file}`, import.meta.url),
    "utf8",
  );
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const fg = body.match(
      /(?:^|[;\s])color:\s*var\(--color-([a-z0-9-]+)\)/i,
    )?.[1];
    const bg = body.match(
      /background(?:-color)?:\s*var\(--color-([a-z0-9-]+)\)/i,
    )?.[1];
    if (!fg || !bg) continue;
    onboardingPairs++;
    if (!declared.has(`${fg}|${bg}`)) {
      console.error(
        `Contrast: ${file} "${selector.trim()}" uses ${fg} on ${bg}, which is not a declared pair in contrast-pairs.json`,
      );
      failures++;
    }
  }
}

if (failures) process.exitCode = 1;
else
  console.log(
    `Readable text contrast: PASS (${pairs.length} pairs, ${onboardingPairs} onboarding rules)`,
  );
