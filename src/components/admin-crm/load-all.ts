import { supabase } from "../../lib/supabase";

/** Every row of a paged platform_* list: each call returns at most 100. */
export async function loadAll<T>(
  name: string,
  args: Record<string, unknown> = {},
) {
  const all: T[] = [];
  for (;;) {
    const { data, error } = await supabase!.rpc(name, {
      ...args,
      p_limit: 100,
      p_offset: all.length,
    });
    if (error) throw error;
    const rows = (data ?? []) as (T & { total_count: number })[];
    all.push(...rows);
    if (rows.length < 100 || all.length >= rows[0].total_count) return all;
  }
}
