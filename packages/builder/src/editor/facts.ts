// The one fact a list row carries in place of a chevron (ADR 31 *Lists*, #1025), and where an
// opening stands on its building: which wall, how far along it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Engine, Id, Reading } from "@sunreye/scene";

/** A size in metres, or how many. */
export type Fact =
  | { readonly size: readonly [number, number] }
  | { readonly count: number }
  | { readonly text: string };

export type Direction = "north" | "east" | "south" | "west";

/** A wall an opening stands on: the compass side it faces, and how long it is. */
export interface Wall {
  readonly edge: Id;
  readonly direction: Direction;
  readonly length: number;
}

/** What a building's reading says of the openings on it. */
export interface Openings {
  readonly fact: Fact;
  readonly wall: Wall;
  /** How far along its wall, which orders the openings on it. */
  readonly offset: number;
}

/** The side a wall running `along` faces, seen from outside: x east, z south. */
function facing([east, south]: readonly [number, number]): Direction {
  // The wall's outward normal is (-south, east), as `along` runs to the viewer's right.
  const [x, z] = [-south, east];

  if (Math.abs(x) > Math.abs(z)) return x > 0 ? "east" : "west";

  return z > 0 ? "south" : "north";
}

/** Each opening of `reading` by its id. */
export function openingsOf(reading: Reading): ReadonlyMap<Id, Openings> {
  const found = new Map<Id, Openings>();

  for (const [id, value] of reading.derived) {
    const edge = value.kind === "opening" ? reading.derived.get(value.edge) : undefined;

    if (value.kind === "opening" && edge?.kind === "edge" && value.along !== undefined)
      found.set(id, {
        fact: { size: [value.width, value.height] },
        wall: { edge: value.edge, direction: facing(value.along), length: edge.length },
        offset: value.offset,
      });
  }

  return found;
}

/** Pitches closer than this, in degrees, are one. */
const SAME = 0.05;

/** The pitch `pitches` share, "mixed" where they differ, none where there are none. */
export function sharedPitch(pitches: readonly number[]): number | "mixed" | undefined {
  const [first, ...rest] = pitches;

  if (first === undefined) return undefined;

  return rest.every((each) => Math.abs(each - first) <= SAME) ? first : "mixed";
}

/** Where an equipment object hangs: its wall, and how far along it. */
export interface Stand {
  readonly wall: Wall;
  readonly offset: number;
}

/** Where the one equipment object `inspected` hangs, from its wall's reading; none for anything
 * else, or where its wall is gone. */
export function standOf(
  engine: Pick<Engine, "read">,
  inspected: readonly { readonly values?: Derived }[],
): Stand | undefined {
  const [one, ...more] = inspected;
  const values = one?.values;

  if (values?.kind !== "equipment" || more.length > 0 || values.along === undefined)
    return undefined;

  const reading = engine.read([values.edge]);
  const edge = "refused" in reading ? undefined : reading.derived.get(values.edge);

  return edge?.kind === "edge"
    ? {
        wall: { edge: values.edge, direction: facing(values.along), length: edge.length },
        offset: values.offset,
      }
    : undefined;
}
