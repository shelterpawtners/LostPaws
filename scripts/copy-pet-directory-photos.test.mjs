import { describe, expect, it } from "vitest";
import { copyPhotos, isCleanJpeg, refusal } from "./lib/pet-directory-photos.mjs";

const segment = (marker, ...data) => [0xff, marker, 0, data.length + 2, ...data];
const jpeg = (...segments) => Uint8Array.from([0xff, 0xd8, ...segments.flat(), ...segment(0xda, 0), 1, 2, 0xff, 0xd9]);
const clean = Buffer.from(jpeg(segment(0xe0, 1), segment(0xdb, 1)));

/** A database with the given pets due, and what happened to it. */
function fake(pets, { changed = [], previous = null } = {}) {
  const files = new Set();
  const done = new Set();
  const db = {
    rpc: async (name, args) => {
      if (name === "service_pet_directory_photos_due")
        return { data: pets.filter((p) => !done.has(p)).map((p) => ({ pet_id: p, listing_id: `l-${p}`, source_path: `u/${p}` })) };
      if (changed.includes(args.p_pet_id)) return { error: new Error("The main photo changed") };
      done.add(args.p_pet_id);
      return { data: previous };
    },
    storage: {
      from: (bucket) => ({
        download: async (path) => (path === "u/missing" ? { error: new Error("Not found") } : { data: new Blob([path]) }),
        upload: async (path) => (files.add(`${bucket}/${path}`), { data: {} }),
        remove: async (paths) => (paths.forEach((p) => files.delete(`${bucket}/${p}`)), { data: [] }),
      }),
    },
  };
  return { db, files, done };
}

describe("copy pet directory photos", () => {
  it("knows a clean JPEG", () => {
    expect(isCleanJpeg(clean)).toBe(true);
    expect(isCleanJpeg(jpeg(segment(0xe0, 1), segment(0xe1, 1)))).toBe(false);
    expect(isCleanJpeg(jpeg(segment(0xfe, 1)))).toBe(false);
    expect(isCleanJpeg(Buffer.from("png"))).toBe(false);
  });

  it("writes to another host only when it is named", () => {
    const live = { url: "https://example.supabase.co", key: "k" };
    expect(refusal(live)).toBeNull();
    expect(refusal({ ...live, apply: true })).toContain("owner's approval");
    expect(refusal({ ...live, apply: true, host: "example.supabase.co" })).toBeNull();
    expect(refusal({ url: "http://127.0.0.1:54321", key: "k", apply: true })).toBeNull();
    expect(refusal({ url: "http://127.0.0.1:54321" })).toContain("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("only counts without --apply", async () => {
    const { db, files } = fake(["a", "b"]);
    expect(await copyPhotos({ db, redraw: async () => clean })).toMatchObject({ due: 2, copied: 0 });
    expect(files.size).toBe(0);
  });

  it("carries on after a failure and leaves no unused copy", async () => {
    const { db, files, done } = fake(["a", "missing", "moved", "b"], { changed: ["moved"] });
    const failures = [];
    const result = await copyPhotos({ db, redraw: async () => clean, apply: true, report: (pet) => failures.push(pet) });
    expect(result).toEqual({ due: 4, copied: 2, failed: 2, incomplete: false });
    expect(failures).toEqual(["missing", "moved"]);
    expect([...done]).toEqual(["a", "b"]);
    expect([...files].every((f) => /^pet-directory-photos\/l-[ab]\/[0-9a-f-]{36}\.jpg$/.test(f))).toBe(true);
    expect(files.size).toBe(2);
  });

  it("refuses a copy that still holds data about the photo", async () => {
    const { db, files } = fake(["a"]);
    const dirty = Buffer.from(jpeg(segment(0xe1, 1)));
    expect(await copyPhotos({ db, redraw: async () => dirty, apply: true })).toMatchObject({ copied: 0, failed: 1 });
    expect(files.size).toBe(0);
  });
});
