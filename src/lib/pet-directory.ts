/**
 * The public pet directory (issue 862). It is switched off in the database
 * until the owner approves a release, and every screen for it stays hidden
 * while it is off.
 */
import { useEffect, useState } from "react";
import { redrawPhoto } from "./shelter-pet-photo";
import { supabase } from "./supabase";

const COPY_BUCKET = "pet-directory-photos";

export type DirectorySettings = {
  pet_id: string;
  pet_name: string;
  show_in_directory: boolean;
  direct_offers: boolean;
  hidden_by_admin: boolean;
  /** True for the primary Guardian, the only one who can switch things on. */
  can_turn_on: boolean;
  listing_id: string;
  main_photo_path: string | null;
  photo_ready: boolean;
  listed: boolean;
  listed_name: string | null;
  listed_city: string | null;
  listed_place: string | null;
};

export type DirectoryListing = {
  listing_id: string;
  pet_name: string | null;
  pet_type: string;
  city: string | null;
  place: string | null;
  photo_bucket: string | null;
  photo_path: string | null;
  adoptable: boolean;
  adopt_code: string | null;
  total_count: number;
};

export const petTypes = [
  { value: "dog", label: "Dog" },
  { value: "cat", label: "Cat" },
  { value: "rabbit", label: "Rabbit" },
  { value: "other", label: "Other pet" },
];
export const petTypeLabel = (type: string) =>
  petTypes.find((item) => item.value === type)?.label ?? "Other pet";

/** A shelter's city says where the pet came from, not where it lives. */
export const placeLabel = (city: string | null, place: string | null) =>
  !city ? "" : place === "adopted" ? `Adopted in ${city}` : city;

/** The rule the database applies before it shows a city. */
export const isCityName = (value: string) =>
  /^\p{L}[\p{L} '’.-]{1,59}$/u.test(value.trim().replace(/\s+/g, " "));

let openCheck: Promise<boolean> | undefined;
/** Asked once per visit. Any failure counts as closed. */
function directoryOpen(): Promise<boolean> {
  openCheck ??= supabase
    ? Promise.resolve(supabase.rpc("pet_directory_open")).then(
        ({ data }) => data === true,
        () => false,
      )
    : Promise.resolve(false);
  return openCheck;
}

/** Undefined while the answer is on its way. */
export function useDirectoryOpen() {
  const [open, setOpen] = useState<boolean>();
  useEffect(() => {
    let current = true;
    void directoryOpen().then((value) => current && setOpen(value));
    return () => {
      current = false;
    };
  }, []);
  return open;
}

export async function loadDirectorySettings() {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("my_pet_directory_settings");
  if (error) throw error;
  return (data ?? []) as DirectorySettings[];
}

/**
 * Makes the listing's own copy of the main photo, redrawn so it carries no
 * location data. Returns true when a new copy is in use. Only the primary
 * Guardian can make one.
 */
export async function syncListingPhoto(pet: DirectorySettings) {
  const source = pet.main_photo_path;
  if (
    !supabase ||
    !source ||
    pet.photo_ready ||
    !pet.can_turn_on ||
    !pet.show_in_directory ||
    pet.hidden_by_admin
  )
    return false;
  const { data } = await supabase.storage.from("pet-photos").download(source);
  const copy = data && (await redrawPhoto(data).catch(() => null));
  if (!copy) return false;
  const path = `${pet.listing_id}/${crypto.randomUUID()}.jpg`;
  const bucket = supabase.storage.from(COPY_BUCKET);
  const upload = await bucket.upload(path, copy, {
    contentType: "image/jpeg",
    // No caching: the copy stops showing the moment the pet is switched off.
    cacheControl: "0",
  });
  if (upload.error) return false;
  const saved = await supabase.rpc("set_pet_directory_photo", {
    p_pet_id: pet.pet_id,
    p_photo_path: path,
    p_source_path: source,
  });
  const unused = saved.error ? path : (saved.data as string | null);
  if (unused) await bucket.remove([unused]);
  return !saved.error;
}
