// Where the label layer's objects stand (#908 *Labels*, #942): each labelled object's top centre,
// its leader's end, and the box round them all, from the read that outlines the selection. Pure.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Element, Id, Reading } from "@sunreye/scene";
import type { Vec3 } from "./camera.ts";

/** The least and the most of x, y and z seen. */
class Extent {
  readonly low = [Infinity, Infinity, Infinity];
  readonly high = [-Infinity, -Infinity, -Infinity];

  see(positions: Float32Array): void {
    for (let at = 0; at + 2 < positions.length; at += 3)
      for (const axis of [0, 1, 2] as const) {
        const value = positions[at + axis] ?? 0;

        this.low[axis] = Math.min(this.low[axis] ?? value, value);
        this.high[axis] = Math.max(this.high[axis] ?? value, value);
      }
  }

  /** A module's four corners, as the engine places it: none where its face is gone. */
  seeModule(value: Derived | undefined): void {
    if (value?.kind !== "module" || !value.corner || !value.across || !value.up) return;

    const { corner, across, up } = value;

    for (const a of [0, 1])
      for (const b of [0, 1])
        this.see(
          Float32Array.from(
            corner,
            (at, axis) => at + a * (across[axis] ?? 0) + b * (up[axis] ?? 0),
          ),
        );
  }

  merge(other: Extent | undefined): void {
    if (other === undefined || other.empty) return;

    this.see(Float32Array.from(other.low));
    this.see(Float32Array.from(other.high));
  }

  get empty(): boolean {
    return !Number.isFinite(this.low[0]);
  }

  /** The middle of its top. */
  get top(): Vec3 {
    const [west = 0, , north = 0] = this.low;
    const [east = 0, top = 0, south = 0] = this.high;

    return [(west + east) / 2, top, (north + south) / 2];
  }

  get corners(): Vec3[] {
    const [lowX = 0, lowY = 0, lowZ = 0] = this.low;
    const [highX = 0, highY = 0, highZ = 0] = this.high;

    return [lowX, highX].flatMap((x) =>
      [lowY, highY].flatMap((y) => [lowZ, highZ].map((z): Vec3 => [x, y, z])),
    );
  }
}

export interface Places {
  /** Each object's top centre, by id; none for one without a mesh. */
  readonly tops: ReadonlyMap<Id, Vec3>;
  /** The corners of the box round them all. */
  readonly corners: readonly Vec3[];
}

/** Whether the mesh of element `mesh` is of object `id`: its own, or one of its part or building. */
const isOf = (id: Id, mesh: Element | undefined): boolean =>
  mesh !== undefined && (mesh.id === id || mesh.part === id || mesh.building === id);

/** The extent of the meshes in `reading` that `mine` says are of the object. */
function extentOf(reading: Reading | undefined, mine: (mesh: Id) => boolean): Extent {
  const extent = new Extent();

  for (const [mesh, { positions }] of reading?.meshes ?? []) if (mine(mesh)) extent.see(positions);

  return extent;
}

/** The extent of module `id` in `reading`: a module has no mesh, a host draws it from its place. */
function moduleOf(reading: Reading | undefined, id: Id): Extent | undefined {
  const value = reading?.derived.get(id);

  if (value?.kind !== "module") return undefined;

  const extent = new Extent();

  extent.seeModule(value);

  return extent;
}

/** Where the objects `ids` stand, from `reading`, their meshes'; with several, `elementOf` says
 * whose a mesh is. */
export function placesOf(
  ids: readonly Id[],
  reading: Reading | undefined,
  elementOf: (id: Id) => Element | undefined,
): Places {
  const all = extentOf(reading, () => true);

  for (const id of ids) all.merge(moduleOf(reading, id));

  const tops = ids.flatMap((id): [Id, Vec3][] => {
    const own =
      moduleOf(reading, id) ??
      extentOf(reading, (mesh) => ids.length === 1 || isOf(id, elementOf(mesh)));

    return own.empty ? [] : [[id, own.top]];
  });

  return { tops: new Map(tops), corners: all.empty ? [] : all.corners };
}
