// Clean copies of photos uploaded before the pet directory (#862). The command
// is scripts/copy-pet-directory-photos.mjs; this part has no side effects of its own.
import { randomUUID } from "node:crypto";

export const SOURCE_BUCKET = "pet-photos";
export const COPY_BUCKET = "pet-directory-photos";
const BATCH = 500;

export const isLocal = (url) => ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);

/** Why a run may not start, or null. Writing anywhere but this computer needs the host typed out. */
export function refusal({ url, key, apply, host }) {
  if (!url || !key) return "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.";
  if (!URL.canParse(url)) return "SUPABASE_URL is not a URL.";
  if (apply && !isLocal(url) && host !== new URL(url).hostname)
    return `This would write to ${new URL(url).hostname}. It needs the owner's approval; then repeat the host with --host.`;
  return null;
}

/** True when a JPEG has no segment that can hold location, camera or caption data. */
export function isCleanJpeg(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda) return true;
    // APP1 (EXIF, XMP), APP3 to APP13 (IPTC and others), APP15 and comments. JFIF, ICC and Adobe color stay.
    if (marker === 0xe1 || (marker >= 0xe3 && marker <= 0xed) || marker === 0xef || marker === 0xfe) return false;
    i += 2 + (bytes[i + 2] << 8) + bytes[i + 3];
  }
  return false;
}

const must = ({ data, error }) => {
  if (error) throw error;
  return data;
};

/**
 * Copies every photo that is due. Safe to run again: only photos without a
 * current copy are due. One failure does not stop the rest.
 */
export async function copyPhotos({ db, redraw, apply = false, report = () => {} }) {
  const seen = new Set();
  const result = { due: 0, copied: 0, failed: 0, incomplete: false };
  for (;;) {
    const rows = must(await db.rpc("service_pet_directory_photos_due", { p_limit: BATCH }));
    const fresh = rows.filter((row) => !seen.has(row.pet_id));
    result.due += fresh.length;
    // Without writing, the same rows come back, so one batch is all there is to see.
    if (!apply || !fresh.length) return { ...result, incomplete: rows.length === BATCH };
    for (const row of fresh) {
      seen.add(row.pet_id);
      try {
        await copyOne(db, redraw, row);
        result.copied += 1;
      } catch (error) {
        result.failed += 1;
        report(row.pet_id, error.message ?? String(error));
      }
    }
  }
}

async function copyOne(db, redraw, row) {
  const copies = db.storage.from(COPY_BUCKET);
  const source = must(await db.storage.from(SOURCE_BUCKET).download(row.source_path));
  const photo = await redraw(Buffer.from(await source.arrayBuffer()));
  if (!isCleanJpeg(photo)) throw new Error("The new copy is not a clean JPEG");
  const path = `${row.listing_id}/${randomUUID()}.jpg`;
  must(await copies.upload(path, photo, { contentType: "image/jpeg", cacheControl: "0" }));
  let previous;
  try {
    previous = must(await db.rpc("service_set_pet_directory_photo", {
      p_pet_id: row.pet_id, p_photo_path: path, p_source_path: row.source_path,
    }));
  } catch (error) {
    // The Guardian changed the photo meanwhile. Best effort: an unused copy is private.
    await copies.remove([path]);
    throw error;
  }
  if (previous) await copies.remove([previous]);
}
