/** "YYYY-MM" in Detroit, `back` months before the month of `now`. */
export function detroitMonth(back = 0, now = new Date()) {
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Detroit",
    year: "numeric",
    month: "2-digit",
  })
    .format(now)
    .split("-")
    .map(Number);
  const index = year * 12 + month - 1 - back;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** A calendar date from the server, "2027-01-05" -> "Jan 5, 2027". */
export function calendarDay(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    dateStyle: "medium",
  });
}
