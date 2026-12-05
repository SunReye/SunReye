// Resize's handles (ADR 31 *Handles per mode*, #925): a wall-line edge's and corner's, a roof
// face's pitch handle and a part's eave-height handle, each where the engine's reading puts its
// element. The edges and corners stand on their part's eaves.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Id, Mesh, Reading } from "@sunreye/scene";
import type { Vec3 } from "./camera.ts";
import type { Sizer } from "./gizmo.ts";
import type { Stood } from "./stood.ts";

export type Flat = readonly [number, number];

export type Edge = Extract<Derived, { readonly kind: "edge" }>;

/** Edges on one line cross by less than this. */
const ALIGNED = 1e-9;

export function placesOf({ derived }: Reading): Map<Id, Flat> {
  const places = new Map<Id, Flat>();

  for (const [id, value] of derived) if (value.kind === "point") places.set(id, [value.x, value.z]);

  return places;
}

export const edgesOf = ({ derived }: Reading): (readonly [Id, Edge])[] =>
  [...derived].flatMap(([id, value]) => (value.kind === "edge" ? [[id, value] as const] : []));

const heightsOf = ({ positions }: Mesh): number[] =>
  Array.from({ length: positions.length / 3 }, (_, at) => positions[at * 3 + 1] ?? 0);

/** The middle of a mesh's corners along `axis`: x, y or z. */
const mean = ({ positions }: Mesh, axis: number): number =>
  positions.reduce((sum, value, at) => (at % 3 === axis ? sum + value : sum), 0) /
  (positions.length / 3);

/** How high the eaves of the part `reading` reads lie: its eave height over its walls' foot. */
export function eavesOf(reading: Reading, part: Id): number {
  const value = reading.derived.get(part);
  const foot = Math.min(...[...reading.meshes.values()].flatMap((mesh) => heightsOf(mesh)));

  return (Number.isFinite(foot) ? foot : 0) + (value?.kind === "part" ? value.eaveHeight : 0);
}

/** The level direction out of a wall line from the edge that runs from `from` to `to`: to its
 * right, as a wall line runs counter-clockwise seen from above. */
function outwardOf([x, z]: Flat, [toX, toZ]: Flat): Flat {
  const length = Math.hypot(toX - x, toZ - z);

  return [-(toZ - z) / length, (toX - x) / length];
}

/** What a part's handles are made from. */
interface Lined {
  readonly building: Id;
  /** Every point of the building, for how far it reaches. */
  readonly all: readonly Flat[];
  readonly places: ReadonlyMap<Id, Flat>;
  readonly edges: readonly (readonly [Id, Edge])[];
  readonly level: number;
}

/** A wall-line edge as a handle is made from it: where it starts and ends, its outward
 * direction, and how far the building reaches behind it. */
interface Side {
  readonly id: Id;
  readonly edge: Edge;
  readonly from: Flat;
  readonly to: Flat;
  readonly outward: Flat;
  readonly reach: number;
}

function sidesOf({ all, places, edges }: Lined): readonly Side[] {
  return edges.flatMap(([id, edge]): Side[] => {
    const [from, to] = [places.get(edge.from), places.get(edge.to)];

    if (from === undefined || to === undefined || edge.length === 0) return [];

    const outward = outwardOf(from, to);
    const out = ([x, z]: Flat): number => x * outward[0] + z * outward[1];

    return [
      {
        id,
        edge,
        from,
        to,
        outward,
        reach: out(from) - Math.min(...all.map((place) => out(place))),
      },
    ];
  });
}

const level = ([x, z]: Flat): Vec3 => [x, 0, z];

function edgeHandles({ building, level: y }: Lined, sides: readonly Side[]): Sizer[] {
  return sides.map(({ id, from, to, outward, reach }) => ({
    handle: "edge",
    id,
    building,
    at: [(from[0] + to[0]) / 2, y, (from[1] + to[1]) / 2],
    outward: level(outward),
    length: reach,
  }));
}

/** The corner where `into` ends and `out` begins: both its edges, the one going out more east or
 * west first, so every corner of a house names its sides alike; one where they are one line. */
function cornerOf({ building, level: y }: Lined, into: Side, out: Side): Sizer {
  const across = into.outward[0] * out.outward[1] - into.outward[1] * out.outward[0];

  const both =
    Math.abs(across) < ALIGNED
      ? [into]
      : [into, out].toSorted((a, b) => Math.abs(b.outward[0]) - Math.abs(a.outward[0]));

  return {
    handle: "corner",
    id: into.edge.to,
    building,
    at: [into.to[0], y, into.to[1]],
    outward: both.map(({ outward }) => level(outward)),
    lengths: both.map(({ reach }) => reach),
  };
}

function cornerHandles(lined: Lined, sides: readonly Side[]): Sizer[] {
  return sides.flatMap((into) => {
    const out = sides.find(({ edge }) => edge.from === into.edge.to);

    return out === undefined ? [] : [cornerOf(lined, into, out)];
  });
}

/** The middle of a mesh's corners, which lies on its face, and how far above its lowest. */
export function middleOf(mesh: Mesh): { readonly at: Vec3; readonly rise: number } | undefined {
  if (mesh.positions.length === 0) return undefined;

  const at: Vec3 = [mean(mesh, 0), mean(mesh, 1), mean(mesh, 2)];

  return { at, rise: at[1] - Math.min(...heightsOf(mesh)) };
}

/** The pitch handles of the faces `reading` reads: a level face and a fixed one have no pitch to
 * set (ADR 30). */
function pitchHandles(building: Id, { derived, meshes }: Reading): Sizer[] {
  return [...derived].flatMap(([id, value]): Sizer[] => {
    const mesh = meshes.get(id);

    const pitched =
      value.kind === "face" && (value.baseEdge !== undefined || value.levelLine !== undefined);

    const middle = pitched && mesh !== undefined ? middleOf(mesh) : undefined;

    return middle === undefined || value.kind !== "face"
      ? []
      : [{ handle: "pitch", id, building, ...middle, pitch: value.pitch }];
  });
}

/** The eave-height handle of `part`: in the middle of its wall line's points, on its eaves. */
function eaveHandle({ building, places, level: y }: Lined, part: Id, height: number): Sizer[] {
  const points = [...places.values()];

  if (points.length === 0) return [];

  const middle = (axis: 0 | 1): number =>
    points.reduce((sum, point) => sum + point[axis], 0) / points.length;

  return [{ handle: "eaveHeight", id: part, building, at: [middle(0), y, middle(1)], height }];
}

function partHandles({ building, all, onFace }: Stood, part: Id, reading: Reading): Sizer[] {
  const value = reading.derived.get(part);

  const lined: Lined = {
    building,
    all: [...placesOf(all).values()],
    places: placesOf(reading),
    edges: edgesOf(reading),
    level: eavesOf(reading, part),
  };

  // A dormer's wall line is no handle: the engine would size its whole building by it (#955).
  const sides = onFace.has(part) ? [] : sidesOf(lined);

  return [
    ...edgeHandles(lined, sides),
    ...cornerHandles(lined, sides),
    ...pitchHandles(building, reading),
    ...eaveHandle(lined, part, value?.kind === "part" ? value.eaveHeight : 0),
  ];
}

/** Resize's handles on `stood`: each of its parts'. A part on a roof face has only its pitch and
 * eave-height handles. */
export const sizers = (stood: Stood): Sizer[] =>
  [...stood.parts].flatMap(([part, reading]) => partHandles(stood, part, reading));
