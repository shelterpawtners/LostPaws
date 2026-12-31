import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import "./requests.css";

type Key = "adoptions" | "organizations" | "offers" | "claims" | "support";

/** `anchor` is on this page; `page` is another page of the admin menu. */
const sections: {
  key: Key;
  anchor?: string;
  page?: string;
  one: string;
  many: string;
}[] = [
  {
    key: "adoptions",
    anchor: "adoption-confirmations",
    one: "adoption confirmation",
    many: "adoption confirmations",
  },
  {
    key: "organizations",
    anchor: "admin-organizations",
    one: "shelter or business",
    many: "shelters and businesses",
  },
  {
    key: "offers",
    anchor: "admin-held-offers",
    one: "held offer",
    many: "held offers",
  },
  {
    key: "claims",
    page: "claims",
    one: "listing claim",
    many: "listing claims",
  },
  {
    key: "support",
    page: "support",
    one: "support request",
    many: "support requests",
  },
];

/** Each read is one the section below already makes. */
const reads: Record<Key, () => Promise<number>> = {
  adoptions: async () =>
    rowsOf(await supabase!.rpc("platform_adoption_confirmations")).length,
  organizations: async () => {
    const rows = rowsOf(
      await supabase!.rpc("platform_organizations", {
        p_status: "waiting",
        p_limit: 1,
      }),
    ) as { total_count: number }[];
    return rows[0]?.total_count ?? 0;
  },
  offers: async () =>
    rowsOf(await supabase!.rpc("platform_held_offers")).length,
  claims: async () =>
    (
      rowsOf(await supabase!.rpc("claim_review_queue")) as { queue: string }[]
    ).filter((row) => row.queue === "pending").length,
  support: async () => {
    const result = await supabase!
      .from("support_tickets")
      .select("id", { count: "exact" })
      .not("status", "in", "(resolved,closed)")
      .limit(1);
    const rows = rowsOf(result);
    return result.count ?? rows.length;
  },
};

function rowsOf(result: { data: unknown; error: unknown }): unknown[] {
  if (result.error) throw result.error;
  return Array.isArray(result.data) ? result.data : [];
}

/** Issue 607: what is waiting on the administrator, linking to each section. */
export function AdminWaitingCounts() {
  const [counts, setCounts] = useState<Partial<Record<Key, number | null>>>({});
  useEffect(() => {
    let current = true;
    const set = (key: Key, value: number | null) => {
      if (current) setCounts((all) => ({ ...all, [key]: value }));
    };
    if (supabase)
      for (const { key } of sections)
        reads[key]().then(
          (value) => set(key, value),
          () => set(key, null),
        );
    return () => {
      current = false;
    };
  }, []);

  // Not a <nav>: the site styles that element as the header menu.
  return (
    <div
      className="waitingCounts"
      role="navigation"
      aria-label="Waiting on you"
    >
      <b>Waiting:</b>
      <ul>
        {sections.map(({ key, anchor, page, one, many }) => {
          const text = `${counts[key] === undefined ? "…" : (counts[key] ?? "?")} ${
            counts[key] === 1 ? one : many
          }`;
          return (
            <li key={key}>
              {page ? (
                <Link to={`?page=${page}`}>{text}</Link>
              ) : (
                <a href={`#${anchor}`}>{text}</a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
