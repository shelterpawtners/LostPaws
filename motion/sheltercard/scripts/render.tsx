/**
 * Renders the ShelterCARD loops without a browser: each frame's SVG goes
 * through resvg to PNG, then ffmpeg encodes the web files into
 * public/brand/sheltercard/motion/. Remotion Studio previews the same scenes
 * (npm run studio); `npm run render:remotion` renders them with Remotion.
 *
 *   npm run render                 all loops
 *   npm run render -- sheltercard-punch --frames 0,60   stills only
 *
 * Needs ffmpeg and python3 with fontTools (brand fonts ship as woff2 and
 * resvg reads ttf, so they are converted once into .cache/fonts).
 */
import { Resvg } from "@resvg/resvg-js";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { SCENES } from "../src/scenes";
import { FPS, SIZE, T, TOKEN_NAMES } from "../src/tokens";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, "..");
const repo = resolve(pkg, "../..");
const out = join(repo, "public/brand/sheltercard/motion");
const cache = join(pkg, ".cache");

// 1. Colours must match the app's tokens.
const css = readFileSync(join(repo, "src/design/tokens.css"), "utf8");
const drift: string[] = [];
for (const [key, name] of Object.entries(TOKEN_NAMES)) {
  const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  const want = T[key as keyof typeof T];
  if (!m || m[1].toLowerCase() !== want.toLowerCase())
    drift.push(`${name}: tokens.css ${m?.[1]} vs ${want}`);
}
if (drift.length) {
  console.error("Token drift:\n- " + drift.join("\n- "));
  process.exit(1);
}

// 2. Fonts as ttf for resvg.
const fontDir = join(cache, "fonts");
mkdirSync(fontDir, { recursive: true });
const fonts = [
  ["outfit", 600],
  ["outfit", 700],
  ["outfit", 800],
  ["manrope", 500],
  ["manrope", 600],
  ["manrope", 700],
].map(([fam, wt]) => {
  const src = join(
    repo,
    `node_modules/@fontsource/${fam}/files/${fam}-latin-${wt}-normal.woff2`,
  );
  const dst = join(fontDir, `${fam}-${wt}.ttf`);
  if (!existsSync(dst))
    execFileSync("python3", [
      "-I",
      "-c",
      "import sys\nfrom fontTools.ttLib import TTFont\nt=TTFont(sys.argv[1]); t.flavor=None; t.save(sys.argv[2])",
      src,
      dst,
    ]);
  return dst;
});

// 3. The mark, inlined so resvg can draw it.
const mark = readFileSync(join(repo, "public/brand/sp/sp-A-mark-on-dark.svg"));
const markHref = `data:image/svg+xml;base64,${mark.toString("base64")}`;

function png(svg: string, width = SIZE) {
  return new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: {
      fontFiles: fonts,
      loadSystemFonts: false,
      defaultFontFamily: "Manrope",
    },
  })
    .render()
    .asPng();
}

const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--") && !/^\d/.test(a));
const fi = args.indexOf("--frames");
const stills = fi >= 0 ? args[fi + 1].split(",").map(Number) : null;

mkdirSync(out, { recursive: true });
const ff = (a: string[]) =>
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], {
    stdio: "inherit",
  });
const kb = (f: string) => `${Math.round(statSync(f).size / 1024)} KB`;

for (const s of SCENES) {
  if (only.length && !only.includes(s.id)) continue;
  const frames = join(cache, "frames", s.id);
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const list = stills ?? Array.from({ length: s.frames }, (_, i) => i);
  const t0 = Date.now();
  for (const f of list) {
    const svg = renderToStaticMarkup(<s.Scene frame={f} markHref={markHref} />);
    writeFileSync(join(frames, `${String(f).padStart(4, "0")}.png`), png(svg));
  }
  console.log(
    `${s.id}: ${list.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  if (stills) continue;

  const seq = join(frames, "%04d.png");
  const base = join(out, s.id);
  ff([
    "-framerate",
    `${FPS}`,
    "-i",
    seq,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "22",
    "-preset",
    "slow",
    "-movflags",
    "+faststart",
    `${base}.mp4`,
  ]);
  ff([
    "-framerate",
    `${FPS}`,
    "-i",
    seq,
    "-c:v",
    "libvpx-vp9",
    "-b:v",
    "0",
    "-crf",
    "36",
    "-row-mt",
    "1",
    `${base}.webm`,
  ]);
  ff([
    "-framerate",
    `${FPS}`,
    "-i",
    seq,
    "-vf",
    "scale=540:-1:flags=lanczos",
    "-c:v",
    "libwebp_anim",
    "-quality",
    "72",
    "-loop",
    "0",
    `${base}-540.webp`,
  ]);
  ff([
    "-framerate",
    `${FPS}`,
    "-i",
    seq,
    "-vf",
    "fps=15,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
    "-loop",
    "0",
    `${base}-480.gif`,
  ]);
  writeFileSync(
    `${base}-poster.png`,
    png(
      renderToStaticMarkup(<s.Scene frame={s.poster} markHref={markHref} />),
      1080,
    ),
  );
  ff([
    "-i",
    `${base}-poster.png`,
    "-c:v",
    "libwebp",
    "-quality",
    "82",
    `${base}-poster.webp`,
  ]);
  rmSync(`${base}-poster.png`);
  for (const ext of [".mp4", ".webm", "-540.webp", "-480.gif", "-poster.webp"])
    console.log(`  ${s.id}${ext} ${kb(base + ext)}`);
}
