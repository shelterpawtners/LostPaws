import type { Json } from "../../supabase/types/database";
import { supabase } from "./supabase";

/** A shelter's own directory page (SP-1, issue 513). The shelter writes every
 * field; nothing here is collected on its behalf. */

export const mediaBucket = "shelter-page-media";

export type Entry = Record<string, string | number>;

export type PageContent = {
  brand?: Entry;
  about?: Entry;
  status?: Entry;
  dropoff?: Entry;
  links?: Entry;
  adoption?: Entry;
  posts?: Entry[];
  pets?: Entry[];
  needs?: Entry[];
};

export type ObjectSection =
  "brand" | "about" | "status" | "dropoff" | "links" | "adoption";
export type ListSection = "posts" | "pets" | "needs";

export type FieldSpec = {
  key: string;
  label: string;
  type?: "text" | "long" | "link" | "number" | "date" | "color" | "image";
  options?: readonly (readonly [value: string, label: string])[];
  max?: number;
};

const space = [
  ["room", "Room"],
  ["filling", "Filling up"],
  ["full", "Full"],
  ["over", "Over capacity"],
] as const;
const intake = [
  ["taking", "Taking strays"],
  ["appointment", "By appointment"],
  ["not_taking", "Not taking"],
] as const;

export const objectSections: {
  key: ObjectSection;
  heading: string;
  help?: string;
  fields: FieldSpec[];
}[] = [
  {
    key: "brand",
    heading: "Your look",
    fields: [
      { key: "logo", label: "Logo", type: "image" },
      { key: "cover", label: "Cover photo", type: "image" },
      { key: "color", label: "Main colour", type: "color" },
      { key: "tagline", label: "Your line", max: 120 },
    ],
  },
  {
    key: "status",
    heading: "Right now",
    help: "Leave a box empty if you do not want to share it. Space shows for 7 days, everything else here for 14.",
    fields: [
      { key: "adoptable_dogs", label: "Dogs ready to adopt", type: "number" },
      { key: "adoptable_cats", label: "Cats ready to adopt", type: "number" },
      { key: "fosters_needed", label: "Foster homes needed", type: "number" },
      { key: "dog_space", label: "Dog space", options: space },
      { key: "cat_space", label: "Cat space", options: space },
      { key: "stray_intake", label: "New strays", options: intake },
    ],
  },
  {
    key: "dropoff",
    heading: "Drop-off",
    help: "Never enter a foster home or volunteer address.",
    fields: [
      { key: "address", label: "Drop-off address", max: 200 },
      { key: "hours", label: "Drop-off hours", max: 200 },
      { key: "instructions", label: "Instructions", type: "long", max: 500 },
      { key: "not_accepted", label: "We cannot accept", max: 300 },
    ],
  },
  {
    key: "adoption",
    heading: "Adopting",
    fields: [
      { key: "fee", label: "Adoption fee", max: 200 },
      { key: "process", label: "How it works", type: "long", max: 1000 },
    ],
  },
  {
    key: "links",
    heading: "Your links",
    help: "Full addresses starting with https://",
    fields: [
      { key: "adopt", label: "Adoptable pets", type: "link" },
      { key: "apply", label: "Adoption application", type: "link" },
      { key: "donate", label: "Donate", type: "link" },
      { key: "wishlist", label: "Wish list", type: "link" },
      { key: "foster", label: "Foster", type: "link" },
      { key: "volunteer", label: "Volunteer", type: "link" },
      { key: "facebook", label: "Facebook", type: "link" },
      { key: "instagram", label: "Instagram", type: "link" },
    ],
  },
  {
    key: "about",
    heading: "About",
    fields: [{ key: "story", label: "Your story", type: "long", max: 2000 }],
  },
];

export const listSections: {
  key: ListSection;
  heading: string;
  item: string;
  limit: number;
  fields: FieldSpec[];
}[] = [
  {
    key: "posts",
    heading: "News and announcements",
    item: "announcement",
    limit: 10,
    fields: [
      { key: "title", label: "Headline", max: 120 },
      { key: "body", label: "Details", type: "long", max: 600 },
      { key: "link", label: "Link", type: "link" },
    ],
  },
  {
    key: "pets",
    heading: "Pets",
    item: "pet",
    limit: 24,
    fields: [
      { key: "name", label: "Name", max: 60 },
      { key: "species", label: "Kind of animal", max: 40 },
      { key: "age", label: "Age", max: 40 },
      { key: "intake_date", label: "Arrived on", type: "date" },
      { key: "photo", label: "Photo", type: "image" },
      { key: "link", label: "Link to this pet", type: "link" },
    ],
  },
  {
    key: "needs",
    heading: "What you need",
    item: "need",
    limit: 30,
    fields: [
      { key: "label", label: "Item", max: 120 },
      {
        key: "priority",
        label: "How soon",
        options: [
          ["urgent", "Urgent"],
          ["needed", "Needed"],
        ],
      },
      { key: "link", label: "Buy link", type: "link" },
    ],
  },
];

export const optionLabel = (key: string, value: string | number) =>
  objectSections
    .flatMap((section) => section.fields)
    .concat(listSections.flatMap((section) => section.fields))
    .find((field) => field.key === key)
    ?.options?.find(([code]) => code === value)?.[1];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function entry(value: unknown): Entry {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (pair): pair is [string, string | number] =>
        (typeof pair[1] === "string" && pair[1] !== "") ||
        typeof pair[1] === "number",
    ),
  );
}

/** The database checks what is written; this keeps the page safe from anything
 * unexpected on the way back, and drops links that are not https. */
export function parseContent(value: unknown): PageContent {
  if (!isRecord(value)) return {};
  const safe = (item: Entry) =>
    Object.fromEntries(
      Object.entries(item).filter(
        ([key, text]) => key !== "link" || /^https:\/\//i.test(String(text)),
      ),
    );
  const content: PageContent = {};
  for (const { key } of objectSections) {
    let item = safe(entry(value[key]));
    if (key === "links")
      item = Object.fromEntries(
        Object.entries(item).filter(([, url]) =>
          /^https:\/\//i.test(String(url)),
        ),
      );
    if (Object.keys(item).length) content[key] = item;
  }
  for (const { key } of listSections) {
    const list = value[key];
    if (!Array.isArray(list)) continue;
    const items = list.map((item) => safe(entry(item)));
    const kept = items.filter((item) => Object.keys(item).length);
    if (kept.length) content[key] = kept;
  }
  return content;
}

export function imagePaths(content: PageContent): string[] {
  return [
    content.brand?.logo,
    content.brand?.cover,
    ...(content.pets ?? []).map((pet) => pet.photo),
  ].filter((path): path is string => typeof path === "string");
}

/** Whole days since an intake date, or null when it is missing or ahead. */
export function daysWaiting(date: unknown, now = new Date()): number | null {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return null;
  const days = Math.floor(
    (now.getTime() - Date.parse(`${date}T00:00:00Z`)) / 86_400_000,
  );
  return days >= 0 ? days : null;
}

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const contrastWithWhite = ([r, g, b]: number[]) =>
  1.05 /
  (0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b) + 0.05);

/** The shelter's colour, darkened until white text on it reaches 7:1
 * (DESIGN.md Readable Text Rule). Undefined when it is not a colour. */
export function readableBrand(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return;
  let parts = [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
  while (contrastWithWhite(parts) < 7)
    parts = parts.map((part) => Math.floor(part * 0.9));
  return `#${parts.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

/** Drops empty rows only, so the database can refuse a bad link out loud
 * instead of the page silently losing it. */
export function tidy(content: PageContent): PageContent {
  return Object.fromEntries(
    Object.entries(content).flatMap(([key, value]) => {
      const kept = Array.isArray(value)
        ? value.filter((item) => Object.keys(item).length)
        : value;
      return Object.keys(kept).length ? [[key, kept]] : [];
    }),
  );
}

function client() {
  if (!supabase) throw new Error("Not connected");
  return supabase;
}

const asDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Fetches the images a viewer may see. Every fetch is checked again, so there
 * is no lasting link to pass around; a data address is one the site's content
 * policy already allows. A file the viewer may not read is left out. */
export async function loadImages(
  paths: string[],
): Promise<Record<string, string>> {
  const found = await Promise.all(
    [...new Set(paths)].map(async (path) => {
      const { data } = await client().storage.from(mediaBucket).download(path);
      return data ? [[path, await asDataUrl(data)]] : [];
    }),
  );
  return Object.fromEntries(found.flat());
}

export async function loadPublicPage(listingId: string) {
  const { data, error } = await client().rpc("public_directory_listing_page", {
    p_listing_id: listingId,
  });
  if (error) throw error;
  const row = data?.[0];
  return row
    ? { content: parseContent(row.content), publishedAt: row.published_at }
    : null;
}

export async function loadDraft(listingId: string) {
  const { data, error } = await client().rpc("directory_listing_page_draft", {
    p_listing_id: listingId,
  });
  if (error) throw error;
  const row = data?.[0];
  return {
    content: parseContent(row?.draft),
    publishedAt: row?.published_at ?? null,
    stamp: row?.draft_updated_at ?? null,
    held: Boolean(row?.held_at),
  };
}

/** Saves over the draft stamped `expected` and returns the new stamp, which
 * publishing must repeat. */
export async function saveDraft(
  listingId: string,
  content: PageContent,
  expected: string | null,
) {
  const { data, error } = await client().rpc(
    "save_directory_listing_page_draft",
    {
      p_listing_id: listingId,
      p_content: tidy(content) as Json,
      p_expected: expected ?? undefined,
    },
  );
  if (error) throw error;
  return data;
}

export async function publishPage(listingId: string, draftStamp: string) {
  const { error } = await client().rpc("publish_directory_listing_page", {
    p_listing_id: listingId,
    p_draft_updated_at: draftStamp,
    p_confirmed: true,
  });
  if (error) throw error;
}

export async function withdrawPage(listingId: string) {
  const { error } = await client().rpc("withdraw_directory_listing_page", {
    p_listing_id: listingId,
  });
  if (error) throw error;
}

const imageTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function uploadImage(listingId: string, file: File) {
  const extension = imageTypes[file.type];
  if (!extension || file.size > 5 * 1024 * 1024)
    throw new Error("Choose a JPG, PNG or WebP image under 5 MB.");
  const path = `${listingId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await client()
    .storage.from(mediaBucket)
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

/** Deletes every file of this page that the content no longer uses, including
 * ones left over from earlier visits. */
export async function removeUnusedImages(
  listingId: string,
  content: PageContent,
) {
  const bucket = client().storage.from(mediaBucket);
  const kept = new Set(imagePaths(content));
  const { data } = await bucket.list(listingId, { limit: 200 });
  const unused = (data ?? [])
    .map((file) => `${listingId}/${file.name}`)
    .filter((path) => !kept.has(path));
  if (unused.length) await bucket.remove(unused);
}
