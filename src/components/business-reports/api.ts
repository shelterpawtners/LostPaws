/** Monthly business redemption reports (607). The rules live in the database. */

export type ReportState =
  | "open"
  | "warning_due"
  | "late"
  | "suspension_pending"
  | "suspended"
  | "submitted";

export type MonthReport = {
  /** First day of the reported month, YYYY-MM-DD. */
  month: string;
  opened_on: string;
  day_number: number;
  state: ReportState;
  redemption_count: number;
  unanswered_count: number;
  disputed_count: number;
  counted_count: number;
  submitted_at: string | null;
  next_due_on: string | null;
};

export type ReportLine = {
  redemption_id: string;
  redeemed_at: string;
  offer_title: string;
  redemption_status: "confirmed" | "disputed" | "reversed";
  answer: "confirmed" | "disputed" | null;
  answer_note: string | null;
  answered_at: string | null;
  is_late: boolean;
  review_outcome: "upheld" | "rejected" | null;
  counted: boolean;
};

export type QueueItem = {
  item_kind: "dispute" | "suspension";
  organization_id: string;
  business_name: string;
  month: string;
  redemption_id: string | null;
  opened_at: string;
  note: string | null;
  is_late: boolean;
  state: "open" | "pending" | "suspended";
};

export type BusinessReportsApi = {
  listReports(organizationId: string): Promise<MonthReport[]>;
  listLines(organizationId: string, month: string): Promise<ReportLine[]>;
  answerLine(
    organizationId: string,
    redemptionId: string,
    answer: "confirmed" | "disputed",
    note?: string,
  ): Promise<void>;
  submitReport(organizationId: string, month: string): Promise<void>;
  queue(): Promise<QueueItem[]>;
  resolveDispute(
    redemptionId: string,
    outcome: "upheld" | "rejected",
    note: string,
  ): Promise<void>;
  liftSuspension(
    organizationId: string,
    month: string,
    note: string,
  ): Promise<void>;
};

type RpcResult = {
  data: unknown;
  error: { code?: string; message: string } | null;
};
type RpcClient = {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<RpcResult>;
};

async function read<T>(call: PromiseLike<RpcResult>): Promise<T> {
  const { data, error } = await call;
  if (!error) return data as T;
  // These codes carry a message written for the person using the page.
  throw new Error(
    ["22023", "55000", "P0002"].includes(error.code ?? "")
      ? error.message
      : "That did not work. Please try again.",
  );
}

export function createBusinessReportsApi(
  client: RpcClient,
): BusinessReportsApi {
  return {
    listReports: (organizationId) =>
      read(
        client.rpc("business_month_reports", {
          p_organization_id: organizationId,
        }),
      ),
    listLines: (organizationId, month) =>
      read(
        client.rpc("business_month_report_lines", {
          p_organization_id: organizationId,
          p_month: month,
        }),
      ),
    answerLine: (organizationId, redemptionId, answer, note) =>
      read(
        client.rpc("answer_business_report_line", {
          p_organization_id: organizationId,
          p_redemption_id: redemptionId,
          p_answer: answer,
          p_note: note ?? null,
        }),
      ),
    submitReport: (organizationId, month) =>
      read(
        client.rpc("submit_business_month_report", {
          p_organization_id: organizationId,
          p_month: month,
        }),
      ),
    queue: () => read(client.rpc("platform_business_report_queue")),
    resolveDispute: (redemptionId, outcome, note) =>
      read(
        client.rpc("platform_resolve_report_dispute", {
          p_redemption_id: redemptionId,
          p_outcome: outcome,
          p_note: note,
        }),
      ),
    liftSuspension: (organizationId, month, note) =>
      read(
        client.rpc("platform_lift_business_suspension", {
          p_organization_id: organizationId,
          p_month: month,
          p_note: note,
        }),
      ),
  };
}

export const monthName = (month: string) =>
  new Date(`${month}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export const detroitDay = (value: string) =>
  new Date(
    value.length === 10 ? `${value}T16:00:00Z` : value,
  ).toLocaleDateString("en-US", { timeZone: "America/Detroit" });
