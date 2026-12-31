import {
  shelterPetErrorMessage,
  type ShelterPet,
} from "../../lib/shelter-pets";
import { supabase } from "../../lib/supabase";

export const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
};

export const day = (value: string) =>
  new Date(
    value.length === 10 ? `${value}T12:00:00` : value,
  ).toLocaleDateString("en-US");

/** Runs one shelter command and returns its first row, or a readable error. */
export async function run<T = Record<string, unknown>>(
  name: string,
  args: Record<string, unknown>,
): Promise<{ row?: T; error?: string }> {
  const { data, error } = await supabase!.rpc(name, args);
  if (error) return { error: shelterPetErrorMessage(error) };
  return { row: (data as T[] | null)?.[0] };
}

// The database returns at most 200 rows at a time.
const pageSize = 200;

/** Every pet row of one shelter, including earlier stays of returned pets. */
export async function loadShelterPets(orgId: string) {
  const all: ShelterPet[] = [];
  for (;;) {
    const { data, error } = await supabase!.rpc("list_shelter_pets", {
      p_shelter_organization_id: orgId,
      p_limit: pageSize,
      p_offset: all.length,
    });
    if (error) throw error;
    const rows = (data ?? []) as ShelterPet[];
    all.push(...rows);
    if (rows.length < pageSize || all.length >= rows[0].total_count) return all;
  }
}
