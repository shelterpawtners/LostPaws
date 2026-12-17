// W-100: guard the prefers-reduced-motion contract.
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");
const styles = read("src/styles.css");
const start = styles.indexOf("@media (prefers-reduced-motion: reduce) {\n  *,");
const block = start < 0 ? "" : styles.slice(start);
const fail = [];
const need = (ok, msg) => ok || fail.push(msg);

need(block, "styles.css: global reduced-motion block missing");
need(
  /transition:\s*none\s*!important/.test(block),
  "global rule must stop transitions",
);
need(
  /animation:\s*none\s*!important/.test(block),
  "global rule must stop animations",
);
need(
  /scroll-behavior:\s*auto\s*!important/.test(block),
  "global rule must stop smooth scroll",
);
need(
  block.includes("*::before") && block.includes("*::after"),
  "global rule must cover pseudo-elements",
);
need(
  block.includes('.spHeroMark[data-phase="static"] .spHeroMarkImage'),
  "static brand mark exemption missing",
);
need(
  /--duration-base:\s*0ms/.test(read("src/design/tokens.css")),
  "duration tokens must collapse to 0ms",
);
need(
  read("src/design/ui/BrandDepth.tsx").includes("prefers-reduced-motion"),
  "BrandDepth must check reduced motion",
);
need(
  read("src/components/RouteFocus.tsx").includes('const behavior = "auto"'),
  "route scroll must not be smooth",
);

if (fail.length) {
  console.error("Reduced motion: FAIL\n- " + fail.join("\n- "));
  process.exit(1);
}
console.log("Reduced motion: PASS");
