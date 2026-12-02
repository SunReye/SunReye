// How a year's months are shared out over Web Workers (ADR 37, #999). A Worker runs each of its
// months alone and keeps each month's years, so a month stays with its Worker from run to run.
// Heavier months go first, each to the Worker with the fewest lit samples so far: a year's cost
// follows its lit samples, and a month is the finest split that merges to the bytes of one run.
// The run is cut by month too, so a Worker is handed its own months' weather alone (#1010).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a run and its weather are read, never written. */
import type { Steps, YearRun } from "@sunreye/scene";

/** A year's weather as columns, as far as which samples are lit. */
export interface Lit {
  readonly start: number;
  readonly step: number;
  readonly ghi: readonly number[];
  readonly dni: readonly number[];
  readonly dhi: readonly number[];
}

/** Each lit sample's count by UTC month. */
function litByMonth({ start, step, ghi, dni, dhi }: Lit): number[] {
  const counts = Array.from({ length: 12 }, () => 0);

  for (const [k, global] of ghi.entries()) {
    if (global > 0 || (dni[k] ?? 0) > 0 || (dhi[k] ?? 0) > 0) {
      const month = utcMonth(start + k * step);

      counts[month] = (counts[month] ?? 0) + 1;
    }
  }

  return counts;
}

/** The UTC months, 0 for January, each of at most `workers` Workers runs, each in calendar
 * order: as many Workers as there are months at most, none without a month. */
export function shares(weather: Lit, workers: number): readonly (readonly number[])[] {
  const counts = litByMonth(weather);
  const size = Math.max(1, Math.min(workers, 12));
  const loads = Array.from({ length: size }, () => 0);
  const shared = Array.from({ length: size }, (): number[] => []);

  const heaviest = [...counts.keys()].toSorted(
    (a, b) => (counts[b] ?? 0) - (counts[a] ?? 0) || a - b,
  );

  for (const month of heaviest) {
    const least = loads.indexOf(Math.min(...loads));

    loads[least] = (loads[least] ?? 0) + (counts[month] ?? 0);
    shared[least]?.push(month);
  }

  return shared.map((months: readonly number[]) => months.toSorted((a, b) => a - b));
}

/** How many Workers share a year's months on a browser lending `cores`: one core stays with the
 * page's own thread and one with the Worker that answers the instant and the maps, and a month
 * is the finest share, so twelve at most. */
export function workersFor(cores: number): number {
  return Math.min(12, Math.max(1, cores - 2));
}

const utcMonth = (unix: number) => new Date(unix * 1000).getUTCMonth();

/** Whether `weather` is what the engine takes and `between` cuts: the fields it knows, its columns
 * of one length, at a whole, positive step from a whole second. Other weather is not cut, so the
 * engine reads, and refuses, it as it would whole. */
function even(weather: Readonly<Steps>): boolean {
  const { start, step, ghi, dni, dhi, temperature, wind } = weather;

  return (
    Number.isInteger(start) &&
    Number.isInteger(step) &&
    step > 0 &&
    Object.keys(weather).length === (wind === undefined ? 6 : 7) &&
    [dni, dhi, temperature, wind ?? ghi].every((column) => column.length === ghi.length)
  );
}

/** `weather` from sample `from` up to `to`, stamped as the whole stamps them. */
function between(weather: Readonly<Steps>, from: number, to: number): Steps {
  const { start, step, ghi, dni, dhi, temperature, wind } = weather;

  return {
    start: start + from * step,
    step,
    ghi: ghi.slice(from, to),
    dni: dni.slice(from, to),
    dhi: dhi.slice(from, to),
    temperature: temperature.slice(from, to),
    ...(wind && { wind: wind.slice(from, to) }),
  };
}

/** `run` as twelve texts, one a UTC month from January (#1010): the run with that month's weather
 * alone, each sample stamped as the whole run stamps it, so the engine's part for the month is
 * the whole run's. A month without a sample is a run of no weather. A month whose samples other
 * months part, in weather of more than a year, takes all from its first to its last: the engine
 * runs the month's alone. */
export function cut(run: Readonly<YearRun>): readonly string[] {
  const { weather } = run;

  if (!even(weather)) return Array.from({ length: 12 }, () => JSON.stringify(run));

  const spans = Array.from({ length: 12 }, (): [number, number] => [0, 0]);

  for (const k of weather.ghi.keys()) {
    const span = spans[utcMonth(weather.start + k * weather.step)];

    if (span !== undefined) [span[0], span[1]] = [span[1] === 0 ? k : span[0], k + 1];
  }

  return spans.map(([from, to]) => JSON.stringify({ ...run, weather: between(weather, from, to) }));
}
