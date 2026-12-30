import { describe, expect, it } from "vitest";
import {
  evaluateReport,
  type NoticeKey,
  type ReportInput,
  type ReportPolicy,
} from "./redemption-reports";

const policy: ReportPolicy = {
  reminderDays: [3, 14],
  disputeAfterCounted: "reverses_count",
  responseAfterSuspensionDeadline: "keeps_suspension_due",
};

// Noon in Detroit on 4 January 2027. Winter offset is -05:00.
const REPORTED = new Date("2027-01-04T12:00:00-05:00");
const at = (local: string, offset = "-05:00") => new Date(`${local}${offset}`);

function run(over: Partial<ReportInput> = {}) {
  const out = evaluateReport({
    reportedAt: REPORTED,
    response: { kind: "none" },
    agreementHasSevenDayRule: true,
    now: REPORTED,
    policy,
    alreadySent: [],
    ...over,
  });
  if (out.status === "invalid_input") throw new Error(out.error);
  return out;
}

const keys = (out: ReturnType<typeof run>) => out.dueNow.map((d) => d.key);

describe("boundaries", () => {
  it.each([
    ["2027-01-11T23:59:59", "waiting", false],
    ["2027-01-12T00:00:00", "counted_by_rule", true],
    ["2027-02-02T23:59:59", "counted_by_rule", true],
    ["2027-02-03T00:00:00", "warned", true],
    ["2027-02-18T23:59:59", "warned", true],
    ["2027-02-19T00:00:00", "suspension_due", true],
  ])("at %s is %s", (now, status, counts) => {
    expect(run({ now: at(now) })).toMatchObject({ status, counts });
  });

  it("never counts on its own without the 7-day rule, but still escalates", () => {
    const over = { agreementHasSevenDayRule: false };
    expect(run({ ...over, now: at("2027-01-12T00:00:00") })).toMatchObject({
      status: "waiting",
      counts: false,
      reason: "awaiting_response",
      nextDueOn: "2027-01-18",
    });
    expect(run({ ...over, now: at("2027-03-01T00:00:00") })).toMatchObject({
      status: "suspension_due",
      counts: false,
      nextDueOn: null,
    });
  });
});

describe("what is due", () => {
  it("names the next date and sends nothing early", () => {
    expect(run()).toMatchObject({ dueNow: [], nextDueOn: "2027-01-07" });
  });

  it("reminds in the app and by email, once", () => {
    const now = at("2027-01-07T00:00:00");
    const first = keys(run({ now }));
    expect(first).toEqual(["reminder:3:in_app", "reminder:3:email"]);
    expect(keys(run({ now, alreadySent: first as NoticeKey[] }))).toEqual([]);
  });

  it("retries only the channel that was not sent", () => {
    expect(
      keys(
        run({
          now: at("2027-01-07T09:00:00"),
          alreadySent: ["reminder:3:in_app"],
        }),
      ),
    ).toEqual(["reminder:3:email"]);
  });

  it("sends only the newest step after missed runs", () => {
    expect(keys(run({ now: at("2027-01-20T00:00:00") }))).toEqual([
      "reminder:14:in_app",
      "reminder:14:email",
    ]);
    expect(keys(run({ now: at("2027-02-03T00:00:00") }))).toEqual([
      "warning:in_app",
      "warning:email",
    ]);
    expect(keys(run({ now: at("2027-02-19T00:00:00") }))).toEqual([
      "suspension",
    ]);
  });

  it("keeps suspension due but not repeated once acted on", () => {
    expect(
      run({ now: at("2027-03-01T00:00:00"), alreadySent: ["suspension"] }),
    ).toMatchObject({ status: "suspension_due", dueNow: [] });
  });
});

describe("responses", () => {
  const answered = (
    kind: "confirmed" | "disputed",
    when: string,
    over: Partial<ReportInput> = {},
  ) =>
    run({
      response: { kind, at: at(when) },
      now: at("2027-04-01T12:00:00", "-04:00"),
      ...over,
    });

  it("counts a confirmation and stops all notices", () => {
    expect(answered("confirmed", "2027-01-05T09:00:00")).toEqual({
      status: "confirmed",
      counts: true,
      reason: "business_confirmed",
      dueNow: [],
      nextDueOn: null,
    });
  });

  it("does not count a dispute made by the end of day 7", () => {
    expect(answered("disputed", "2027-01-11T23:59:59")).toMatchObject({
      status: "disputed",
      counts: false,
      reason: "disputed",
    });
  });

  it("treats a later dispute as the policy says", () => {
    const when = "2027-01-12T00:00:00";
    expect(answered("disputed", when).counts).toBe(false);
    expect(
      answered("disputed", when, {
        policy: { ...policy, disputeAfterCounted: "count_stands" },
      }),
    ).toMatchObject({ counts: true, reason: "agreement_seven_day_rule" });
  });

  it("clears the warning with a response after day 30", () => {
    expect(answered("confirmed", "2027-02-10T12:00:00")).toMatchObject({
      status: "confirmed",
      dueNow: [],
    });
  });

  it("treats a response around day 45 as the policy says", () => {
    expect(answered("confirmed", "2027-02-18T23:59:59").status).toBe(
      "confirmed",
    );
    const late = "2027-02-19T00:00:00";
    expect(answered("confirmed", late)).toMatchObject({
      status: "suspension_due",
      counts: true,
    });
    expect(
      answered("confirmed", late, {
        policy: {
          ...policy,
          responseAfterSuspensionDeadline: "clears_suspension_due",
        },
      }),
    ).toMatchObject({ status: "confirmed", dueNow: [] });
  });
});

describe("daylight saving in Detroit", () => {
  it("keeps calendar deadlines when clocks spring forward (14 March 2027)", () => {
    const reportedAt = at("2027-03-10T23:30:00");
    const before = at("2027-03-17T23:59:59", "-04:00");
    const after = at("2027-03-18T00:00:00", "-04:00");
    expect(run({ reportedAt, now: before }).counts).toBe(false);
    expect(run({ reportedAt, now: after }).counts).toBe(true);
  });

  it("keeps calendar deadlines when clocks fall back (7 November 2027)", () => {
    const reportedAt = at("2027-11-03T00:30:00", "-04:00");
    expect(run({ reportedAt, now: at("2027-11-10T23:59:59") }).counts).toBe(
      false,
    );
    expect(run({ reportedAt, now: at("2027-11-11T00:00:00") }).counts).toBe(
      true,
    );
  });

  it("uses the Detroit date of the report, not the UTC date", () => {
    // 23:30 on 4 January in Detroit is already 5 January in UTC.
    const reportedAt = new Date("2027-01-05T04:30:00Z");
    expect(run({ reportedAt, now: reportedAt }).nextDueOn).toBe("2027-01-07");
  });
});

describe("invalid input", () => {
  const bad = new Date("nope");
  it.each<[string, Partial<ReportInput>, string]>([
    ["report date", { reportedAt: bad }, "invalid_date"],
    ["now", { now: bad }, "invalid_date"],
    [
      "response date",
      { response: { kind: "confirmed", at: bad } },
      "invalid_date",
    ],
    ["future report", { now: at("2027-01-01T00:00:00") }, "future_dated"],
    [
      "early response",
      { response: { kind: "disputed", at: at("2027-01-01T00:00:00") } },
      "response_before_report",
    ],
    [
      "reminder day",
      { policy: { ...policy, reminderDays: [45] } },
      "invalid_policy",
    ],
  ])("rejects a bad %s", (_name, over, error) => {
    expect(
      evaluateReport({
        reportedAt: REPORTED,
        response: { kind: "none" },
        agreementHasSevenDayRule: true,
        now: REPORTED,
        policy,
        alreadySent: [],
        ...over,
      }),
    ).toEqual({ status: "invalid_input", error });
  });
});
