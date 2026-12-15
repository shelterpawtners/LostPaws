export type EventTiming = "unscheduled" | "upcoming" | "now" | "ended";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Where an event sits relative to `now`. With an end time, an event is
 * happening now between its start and end. Without one, it counts as ended a
 * day after it starts, and is never shown as "happening now" because its
 * length is unknown.
 */
export function eventTiming(
  startsAt: string | null,
  endsAt: string | null,
  now: Date = new Date(),
): EventTiming {
  const start = startsAt ? new Date(startsAt).getTime() : NaN;
  if (Number.isNaN(start)) return "unscheduled";
  const end = endsAt ? new Date(endsAt).getTime() : NaN;
  const current = now.getTime();
  if (!Number.isNaN(end)) {
    if (current >= end) return "ended";
    return current >= start ? "now" : "upcoming";
  }
  return current >= start + DAY_MS ? "ended" : "upcoming";
}

export const eventTimingLabels: Partial<Record<EventTiming, string>> = {
  now: "Happening now",
  ended: "Ended",
};
