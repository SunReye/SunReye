// How a year's months are shared out over Web Workers (ADR 37, #999). A Worker runs each of its
// months alone and keeps each month's years, so a month stays with its Worker from run to run.
// Heavier months go first, each to the Worker with the fewest lit samples so far: a year's cost
// follows its lit samples, and a month is the finest split that merges to the bytes of one run.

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
      const month = new Date((start + k * step) * 1000).getUTCMonth();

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
