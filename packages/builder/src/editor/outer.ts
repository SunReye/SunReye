// A drawing's outer lines (ADR 31 *Roof from lines*): those on the outline of what its loops
// enclose, seen from above, as the engine's answers place its points. Every outer line starts as
// an eave; a line between two loops never is one. Pure: it keeps nothing.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the rule takes no ReadonlyMap for readonly. */
import type { Flat, Id } from "@sunreye/scene";

/** A line between two points, by their ids. */
export interface Drawn {
  readonly id: Id;
  readonly from: Id;
  readonly to: Id;
}

/** One way along a line. */
interface Half {
  readonly line: Id;
  readonly from: Id;
  readonly to: Id;
  /** Degrees anticlockwise from east, seen from above with north up. */
  readonly angle: number;
}

/** Each point's lines going out of it, anticlockwise from east. */
function fansOf(lines: readonly Drawn[], places: ReadonlyMap<Id, Flat>): Map<Id, Half[]> {
  const fans = new Map<Id, Half[]>();

  for (const { id, from, to } of lines)
    for (const [a, b] of [
      [from, to],
      [to, from],
    ] as const) {
      const [p, q] = [places.get(a), places.get(b)];

      if (p === undefined || q === undefined) continue;

      const half: Half = { line: id, from: a, to: b, angle: Math.atan2(p[1] - q[1], q[0] - p[0]) };

      fans.set(a, [...(fans.get(a) ?? []), half]);
    }

  for (const fan of fans.values()) fan.sort((a, b) => a.angle - b.angle);

  return fans;
}

/** The half after `half` round the region on its left: at its end, the next line clockwise
 * from the way back. */
function nextOf(half: Half, fans: ReadonlyMap<Id, readonly Half[]>): Half | undefined {
  const fan = fans.get(half.to) ?? [];
  const back = fan.findIndex(({ line, to }) => line === half.line && to === half.from);

  return fan[(back - 1 + fan.length) % fan.length];
}

/** Twice the area, anticlockwise positive with north up, of the round of `halves`. */
function areaOf(halves: readonly Half[], places: ReadonlyMap<Id, Flat>): number {
  let area = 0;

  for (const { from, to } of halves) {
    const [p, q] = [places.get(from), places.get(to)];

    // North up: z runs the other way.
    if (p !== undefined && q !== undefined) area += p[0] * -q[1] - q[0] * -p[1];
  }

  return area;
}

/** The round of halves from `start` back to it, none of them `seen` before: each is seen now. */
function roundFrom(start: Half, fans: ReadonlyMap<Id, readonly Half[]>, seen: Set<Half>): Half[] {
  const round: Half[] = [];

  for (let half: Half | undefined = start; half && !seen.has(half); half = nextOf(half, fans)) {
    seen.add(half);
    round.push(half);
  }

  return round;
}

/** The lines on the outer round of their drawing: a round that encloses nothing, anticlockwise,
 * is a loop's inside. */
export function outerOf(lines: readonly Drawn[], places: ReadonlyMap<Id, Flat>): Id[] {
  const fans = fansOf(lines, places);
  const seen = new Set<Half>();
  const outer = new Set<Id>();

  for (const start of [...fans.values()].flat()) {
    const round = roundFrom(start, fans, seen);

    if (round.length > 0 && areaOf(round, places) <= 0)
      for (const { line } of round) outer.add(line);
  }

  return lines.flatMap(({ id }) => (outer.has(id) ? [id] : []));
}
