import { describe, expect, it } from "vitest";
import { eventTiming } from "./event-timing";

const now = new Date("2026-12-15T15:00:00Z");

describe("eventTiming", () => {
  it("treats a missing or invalid start as unscheduled", () => {
    expect(eventTiming(null, null, now)).toBe("unscheduled");
    expect(eventTiming("not a date", null, now)).toBe("unscheduled");
  });

  it("uses the end time when there is one", () => {
    expect(
      eventTiming("2026-12-16T15:00:00Z", "2026-12-16T18:00:00Z", now),
    ).toBe("upcoming");
    expect(
      eventTiming("2026-12-15T14:00:00Z", "2026-12-15T18:00:00Z", now),
    ).toBe("now");
    expect(
      eventTiming("2026-12-15T10:00:00Z", "2026-12-15T12:00:00Z", now),
    ).toBe("ended");
  });

  it("ends an event with no end time a day after it starts", () => {
    expect(eventTiming("2026-12-15T10:00:00Z", null, now)).toBe("upcoming");
    expect(eventTiming("2026-12-14T14:59:00Z", null, now)).toBe("ended");
  });
});
