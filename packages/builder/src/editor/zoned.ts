// The plant's wall clock (ADR 3, ADR 35 *Time slider*): a plant-local day and minutes, and the
// instant they name, in an IANA zone, whatever the browser's own zone is.

/** `YYYY-MM-DD` and minutes since that day's midnight, on the plant's wall clock. */
export interface Wall {
  readonly day: string;
  readonly minutes: number;
}

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** One formatter per zone: building one costs far more than formatting with it. */
const FORMATS = new Map<string, Intl.DateTimeFormat>();

function formatOf(zone: string): Intl.DateTimeFormat {
  const kept = FORMATS.get(zone);

  if (kept !== undefined) return kept;

  const made = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });

  FORMATS.set(zone, made);

  return made;
}

/** How far `zone`'s wall clock is ahead of UTC at `at`, in ms, to the minute. */
function offset(zone: string, at: number): number {
  const field = new Map(
    formatOf(zone)
      .formatToParts(at)
      .map((part: Readonly<Intl.DateTimeFormatPart>) => [part.type, part.value]),
  );

  const part = (name: Intl.DateTimeFormatPartTypes) => Number(field.get(name) ?? 0);

  const wall = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));

  return wall - (at - (at % MINUTE_MS));
}

/** The wall clock in `zone` at `at`, ms since 1970. */
export function wallOf(zone: string, at: number): Wall {
  const wall = at + offset(zone, at);
  const midnight = Math.floor(wall / DAY_MS) * DAY_MS;

  return {
    day: new Date(midnight).toISOString().slice(0, 10),
    minutes: Math.floor((wall - midnight) / MINUTE_MS),
  };
}

/** The instant, ms since 1970, `zone`'s wall clock reads `minutes` into `day`. */
export function instantOf(zone: string, { day, minutes }: Wall): number {
  const wall = Date.parse(`${day}T00:00Z`) + minutes * MINUTE_MS;
  // The offset at the wall time can differ from a guess's on a day the clocks change.
  const guess = wall - offset(zone, wall);

  return wall - offset(zone, guess);
}

/** The day `days` after `day`, both `YYYY-MM-DD`. */
export function dayAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** A wall clock's `minutes` past midnight as "hh:mm". */
export const clockOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
