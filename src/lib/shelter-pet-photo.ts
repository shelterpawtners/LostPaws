/**
 * The photo of a pet in a shelter's care (issue 607). Files are in a private
 * bucket; storage rules decide who can open one on every request, so photos
 * are downloaded, never linked.
 */
import { useEffect, useState } from "react";
import { imageDataUrl } from "./image-data-url";
import { supabase } from "./supabase";

const BUCKET = "shelter-pet-photos";
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_EDGE = 1600;

/** The longest edge is at most MAX_EDGE; small photos keep their size. */
export function photoSize(width: number, height: number) {
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Redraws the photo as a new JPEG, which leaves its location data behind. */
export async function redrawPhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, photoSize(bitmap.width, bitmap.height));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("No image"))),
        "image/jpeg",
        0.82,
      ),
    );
  } finally {
    bitmap.close();
  }
}

/** Uploads a photo for the pet and returns its path, or a readable error. */
export async function uploadPetPhoto(
  shelterId: string,
  shelterPetId: string,
  file: File,
): Promise<{ path?: string; error?: string }> {
  if (file.size > MAX_SOURCE_BYTES)
    return { error: "Choose a photo smaller than 20 MB." };
  const photo = await redrawPhoto(file).catch(() => null);
  if (!photo) return { error: "Choose a JPEG, PNG or WebP photo." };
  const path = `${shelterId}/${shelterPetId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase!.storage
    .from(BUCKET)
    // No caching: access ends the moment the pet is no longer adoptable.
    .upload(path, photo, { contentType: "image/jpeg", cacheControl: "0" });
  return error
    ? { error: "The photo didn’t upload. Check your connection and try again." }
    : { path };
}

/** Best effort: a file left behind is private and not in use. */
export async function removePetPhoto(path: string) {
  await supabase!.storage.from(BUCKET).remove([path]);
}

/** The photo as an address to show: undefined while loading, null if unavailable. */
export function usePetPhoto(path: string | null | undefined) {
  const [photo, setPhoto] = useState<{ path: string; url: string | null }>();
  useEffect(() => {
    if (!supabase || !path) return;
    let current = true;
    void supabase.storage
      .from(BUCKET)
      .download(path)
      .then(({ data }) => data && imageDataUrl(data))
      .catch(() => null)
      .then((url) => {
        if (current) setPhoto({ path, url });
      });
    return () => {
      current = false;
    };
  }, [path]);
  if (!path) return null;
  return photo?.path === path ? photo.url : undefined;
}
