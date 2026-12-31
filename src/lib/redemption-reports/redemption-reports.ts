/**
 * SUPERSEDED 2026-12-31 by D-060 for monthly reports: a late report no longer
 * suspends a business, and the schedule lives in the database.
 *
 * Unanswered redemption reports (owner decision OWN-15, issue 750; 607).
 * Synthetic pure logic: nothing imports it, it sends nothing, and it suspends
 * nobody. It only says what state a Guardian's report is in and what is due.
 *
 * ASSUMPTIONS, not stated by the decision (open questions for the owner):
 * - Days are America/Detroit calendar days; the report day is day 0. Clock
 *   time and daylight saving therefore never move a deadline.
 * - "After 7 days" and "after 45 days": the business keeps all of day 7 and
 *   day 45, so those take effect when day 8 and day 46 begin.
 * - "At 30 days": the warning is due as day 30 begins.
 * - The warning, like the reminders, goes both in the app and by email.
 * - Any response, confirmed or disputed, ends reminders and the warning.
 * - Without the 7-day rule, 30 and 45 days still apply.
 * - A late run sends only the newest step: a reminder is dropped once a later
 *   one or the warning is due, and the warning once suspension is due, even if
 *   it never went out.
 * What lifts a suspension already carried out is not modelled.
 */

/** A calendar date, YYYY-MM-DD, on the Detroit calendar. */
export type IsoDate = string;

export const REPORT_TIME_ZONE = "America/Detroit";
export const RULE_COUNT_DAYS = 7;
export const WARNING_DAY = 30;
export const SUSPENSION_DAYS = 45;
export const NOTICE_CHANNELS = ["in_app", "email"] as const;

export type NoticeChannel = (typeof NOTICE_CHANNELS)[number];

/** One key per channel, so a failed email is retried without a second alert. */
export type NoticeKey =
  | `reminder:${number}:${NoticeChannel}`
  | `warning:${NoticeChannel}`
  | "suspension";

export type BusinessResponse =
  { kind: "none" } | { kind: "confirmed" | "disputed"; at: Date };

/** Choices the decision leaves open. No defaults: the caller must choose. */
export type ReportPolicy = {
  /** Days 0 to 44 on which the business is reminded. */
  reminderDays: readonly number[];
  /** A dispute that arrives after the report counted under the 7-day rule. */
  disputeAfterCounted: "reverses_count" | "count_stands";
  /** A response that arrives after the 45 days have passed. */
  responseAfterSuspensionDeadline:
    "clears_suspension_due" | "keeps_suspension_due";
};

export type ReportInput = {
  reportedAt: Date;
  response: BusinessResponse;
  agreementHasSevenDayRule: boolean;
  now: Date;
  policy: ReportPolicy;
  /** Keys already sent or acted on. */
  alreadySent: readonly NoticeKey[];
};

export type ReportError =
  "invalid_date" | "future_dated" | "response_before_report" | "invalid_policy";

export type DueItem =
  | {
      kind: "reminder" | "warning";
      channel: NoticeChannel;
      key: NoticeKey;
    }
  | { kind: "suspension"; key: "suspension" };

export type CountReason =
  | "business_confirmed"
  | "agreement_seven_day_rule"
  | "awaiting_response"
  | "disputed";

export type ReportOutcome =
  | {
      status:
        | "waiting"
        | "counted_by_rule"
        | "warned"
        | "suspension_due"
        | "confirmed"
        | "disputed";
      counts: boolean;
      reason: CountReason;
      dueNow: DueItem[];
      /** The next day something changes or falls due, if nobody responds. */
      nextDueOn: IsoDate | null;
    }
  | { status: "invalid_input"; error: ReportError };

const DAY_MS = 86_400_000;

const detroitFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: REPORT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function detroitDate(at: Date): IsoDate {
  return detroitFormat.format(at);
}

function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function validate(input: ReportInput): ReportError | null {
  const { reportedAt, response, now, policy } = input;
  const dates = [reportedAt, now];
  if (response.kind !== "none") dates.push(response.at);
  if (dates.some((d) => Number.isNaN(d.getTime()))) return "invalid_date";
  if (dates.some((d) => d.getTime() > now.getTime())) return "future_dated";
  if (response.kind !== "none" && response.at < reportedAt)
    return "response_before_report";
  const badDay = policy.reminderDays.some(
    (d) => !Number.isInteger(d) || d < 0 || d >= SUSPENSION_DAYS,
  );
  return badDay ? "invalid_policy" : null;
}

export function evaluateReport(input: ReportInput): ReportOutcome {
  const error = validate(input);
  if (error) return { status: "invalid_input", error };
  const { response, policy, agreementHasSevenDayRule: hasRule } = input;

  const reported = detroitDate(input.reportedAt);
  const countsOn = addDays(reported, RULE_COUNT_DAYS + 1);
  const warningOn = addDays(reported, WARNING_DAY);
  const suspensionOn = addDays(reported, SUSPENSION_DAYS + 1);
  const today = detroitDate(input.now);
  const sent = new Set(input.alreadySent);
  const suspension: DueItem[] = sent.has("suspension")
    ? []
    : [{ kind: "suspension", key: "suspension" }];

  if (response.kind !== "none") {
    const on = detroitDate(response.at);
    const countedFirst = hasRule && on >= countsOn;
    const counts =
      response.kind === "confirmed" ||
      (countedFirst && policy.disputeAfterCounted === "count_stands");
    const reason: CountReason =
      response.kind === "confirmed"
        ? "business_confirmed"
        : counts
          ? "agreement_seven_day_rule"
          : "disputed";
    const stillDue =
      on >= suspensionOn &&
      policy.responseAfterSuspensionDeadline === "keeps_suspension_due";
    return {
      status: stillDue ? "suspension_due" : response.kind,
      counts,
      reason,
      dueNow: stillDue ? suspension : [],
      nextDueOn: null,
    };
  }

  const counts = hasRule && today >= countsOn;
  const status =
    today >= suspensionOn
      ? "suspension_due"
      : today >= warningOn
        ? "warned"
        : counts
          ? "counted_by_rule"
          : "waiting";

  const notices = (
    kind: "reminder" | "warning",
    prefix: `reminder:${number}` | "warning",
  ): DueItem[] =>
    NOTICE_CHANNELS.map((channel) => ({
      kind,
      channel,
      key: `${prefix}:${channel}` as NoticeKey,
    })).filter((item) => !sent.has(item.key));

  const reminders = policy.reminderDays.map((day) => ({
    day,
    on: addDays(reported, day),
  }));
  const latest = Math.max(
    -1,
    ...reminders.filter((r) => r.on <= today).map((r) => r.day),
  );

  let dueNow: DueItem[] = [];
  if (status === "suspension_due") dueNow = suspension;
  else if (status === "warned") {
    // A reminder dated after the warning is still its own step.
    dueNow = [
      ...notices("warning", "warning"),
      ...(latest > WARNING_DAY
        ? notices("reminder", `reminder:${latest}`)
        : []),
    ];
  } else if (latest >= 0) {
    dueNow = notices("reminder", `reminder:${latest}`);
  }

  const upcoming = [
    ...reminders.map((r) => r.on),
    ...(hasRule ? [countsOn] : []),
    warningOn,
    suspensionOn,
  ]
    .filter((on) => on > today)
    .sort();

  return {
    status,
    counts,
    reason: counts ? "agreement_seven_day_rule" : "awaiting_response",
    dueNow,
    nextDueOn: upcoming[0] ?? null,
  };
}
