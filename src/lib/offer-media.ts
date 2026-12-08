import { supabase } from "./supabase";

export const OFFER_MEDIA_BUCKET = "event-offer-media";

export function mediaPublicUrl(path: string | null | undefined) {
  return path && supabase
    ? supabase.storage.from(OFFER_MEDIA_BUCKET).getPublicUrl(path).data
        .publicUrl
    : "";
}

// Structured offer destinations are HTTPS deep links.
export function isSafeHttpsUrl(value: string): boolean {
  if (!value.trim()) return true; // empty is allowed; the field is optional
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
