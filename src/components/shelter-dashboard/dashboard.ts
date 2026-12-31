/**
 * Shelter dashboard (issue 607 L3). The database decides what is in each list
 * and count; these helpers load, label and export it.
 */
import { supabase } from "../../lib/supabase";

export const todoBuckets = [
  "finish_entry",
  "certify",
  "paperwork_missing",
  "handoff_waiting",
  "invite_expiring",
] as const;

export const stageBuckets = [
  "in_care",
  "certified",
  "adoptable",
  "handoff_pending",
  "adopted",
] as const;

export type Bucket =
  (typeof todoBuckets)[number] | (typeof stageBuckets)[number];

export const bucketLabels: Record<Bucket, string> = {
  finish_entry: "Pets to finish entering",
  certify: "Pets to certify",
  paperwork_missing: "Paperwork missing",
  handoff_waiting: "Handoffs waiting on a Guardian",
  invite_expiring: "Invitations expiring in 7 days",
  in_care: "In care",
  certified: "Certified",
  adoptable: "Adoptable",
  handoff_pending: "Handoff pending",
  adopted: "Adopted",
};

export type ReportMetric = "pet_entered" | "adoption" | "offer_used";

export const metricLabels: Record<ReportMetric, string> = {
  pet_entered: "Pet entered",
  adoption: "Adoption completed",
  offer_used: "Offer used",
};

export type Counts = Record<Bucket, number>;

export type DashboardItem = {
  shelter_pet_id: string;
  pet_name: string;
  species: string;
  source_animal_id: string | null;
  due_at: string | null;
  total_count: number;
};

export type ReportSummary = {
  pets_entered: number;
  adoptions_completed: number;
  average_days_to_adoption: number | null;
  offers_used: number;
};

export type ReportRow = {
  metric: ReportMetric;
  shelter_pet_id: string;
  pet_name: string;
  species: string;
  source_animal_id: string | null;
  occurred_at: string;
  days_to_adoption: number | null;
  offer_title: string | null;
  total_count: number;
};

export const pageSize = 50;

async function call<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T[]> {
  if (!supabase) throw new Error("Connection unavailable");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return (data ?? []) as T[];
}

export async function loadCounts(organizationId: string): Promise<Counts> {
  const rows = await call<{ bucket: Bucket; item_count: number }>(
    "shelter_dashboard_counts",
    { p_shelter_organization_id: organizationId },
  );
  return Object.fromEntries(
    rows.map((r) => [r.bucket, Number(r.item_count)]),
  ) as Counts;
}

export function loadItems(
  organizationId: string,
  bucket: Bucket,
  offset = 0,
): Promise<DashboardItem[]> {
  return call<DashboardItem>("shelter_dashboard_items", {
    p_shelter_organization_id: organizationId,
    p_bucket: bucket,
    p_limit: pageSize,
    p_offset: offset,
  });
}

export async function loadReport(
  organizationId: string,
  from: string,
  to: string,
): Promise<ReportSummary> {
  const [row] = await call<ReportSummary>("shelter_dashboard_report", {
    p_shelter_organization_id: organizationId,
    p_from: from,
    p_to: to,
  });
  if (!row) throw new Error("No report");
  return row;
}

/** Every row of the report, page by page, so the download is complete. */
export async function loadReportRows(
  organizationId: string,
  from: string,
  to: string,
): Promise<ReportRow[]> {
  const all: ReportRow[] = [];
  for (;;) {
    const page = await call<ReportRow>("shelter_dashboard_report_rows", {
      p_shelter_organization_id: organizationId,
      p_from: from,
      p_to: to,
      p_metric: null,
      p_limit: 200,
      p_offset: all.length,
    });
    all.push(...page);
    if (!page.length || all.length >= Number(page[0].total_count)) return all;
  }
}

/** One CSV cell. A spreadsheet must never read a value as a formula. */
export function csvCell(value: string | number | null | undefined): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Named columns only, so nothing else a row carries can reach the file. */
export function reportCsv(rows: ReportRow[]): string {
  const header = [
    "Type",
    "Pet",
    "Species",
    "Shelter animal ID",
    "Date",
    "Days to adoption",
    "Offer",
  ];
  const lines = rows.map((r) =>
    [
      metricLabels[r.metric],
      r.pet_name,
      r.species,
      r.source_animal_id,
      // The Michigan calendar day, as the report's range is counted.
      new Date(r.occurred_at).toLocaleDateString("en-CA", {
        timeZone: "America/Detroit",
      }),
      r.days_to_adoption,
      r.offer_title,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}

/** The existing shelter pet screen for one pet. */
export const petHref = (shelterPetId: string, organizationId: string) =>
  `/shelter/adoptions?shelter=${encodeURIComponent(organizationId)}&record=${encodeURIComponent(shelterPetId)}`;

export function dashboardErrorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as {
    code?: string;
    message?: string;
  };
  if (code === "42501")
    return "Only active staff of a shelter or rescue can see this.";
  if (code === "22023" && message) return message;
  return "That didn’t load. Check your connection and try again.";
}
