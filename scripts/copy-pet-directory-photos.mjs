#!/usr/bin/env node
// One-time clean copies of pet photos uploaded before the pet directory (#862).
//
// Run it before the directory opens. Without it, pets are listed without a photo until their
// Guardian saves one again. Each photo is redrawn as a new JPEG of at most 1600 pixels, which
// leaves location and camera data behind, and stored in the private pet-directory-photos bucket.
// The original is never changed. Safe to run again.
//
//   Count only, writes nothing:
//     SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/copy-pet-directory-photos.mjs
//   Copy, on a local database:
//     ... node scripts/copy-pet-directory-photos.mjs --apply
//   Copy anywhere else, only after the owner approves it:
//     ... node scripts/copy-pet-directory-photos.mjs --apply --host <hostname of SUPABASE_URL>
//
// The key comes from the environment only; never put it in a file or a command argument.
// Drawing uses the Chromium that Playwright installs (npx playwright install chromium), or the
// one named in CHROMIUM_PATH.
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";
import { copyPhotos, refusal } from "./lib/pet-directory-photos.mjs";

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const host = argv.includes("--host") ? argv[argv.indexOf("--host") + 1] : undefined;
const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, CHROMIUM_PATH: executablePath } = process.env;

const refused = refusal({ url, key, apply, host });
if (refused) {
  console.error(refused);
  process.exit(2);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const browser = apply ? await chromium.launch({ executablePath }) : null;
try {
  const page = await browser?.newPage();
  // The same drawing as src/lib/shelter-pet-photo.ts.
  const redraw = async (bytes) =>
    Buffer.from(
      await page.evaluate(async (base64) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:application/octet-stream;base64,${base64}`)).blob());
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
      }, bytes.toString("base64")),
      "base64",
    );
  const result = await copyPhotos({ db, redraw, apply, report: (pet, why) => console.error(`pet ${pet}: ${why}`) });
  console.log(`${apply ? "Copied" : "Count only"}: ${result.due}${!apply && result.incomplete ? " or more" : ""} due, ${result.copied} copied, ${result.failed} failed.`);
  if (apply && result.incomplete) console.log("More may be due. Fix the failures above and run it again.");
  if (result.failed) process.exitCode = 1;
} finally {
  await browser?.close();
}
