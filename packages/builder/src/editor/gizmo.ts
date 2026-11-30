// The transform gizmo (ADR 31 *Handles per mode*, #924): Move's arrows along the ground axes and
// the eave's direction and its free drag, Rotate's one vertical ring. Where it stands comes from
// the engine's reading of the selection; which handles show, and which one a press is on, from
// the camera. Loads no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Id, ModuleValues, Reading } from "@sunreye/scene";
import { frameOf, type Camera, type Vec3 } from "./camera.ts";
import type { RoofHandle } from "./roof-handles.ts";
import type { GroundSizer } from "./obstacle-handles.ts";
import type { OpeningHandle } from "./opening-handles.ts";
import type { BalconySizer } from "./balcony-handles.ts";
import type { FieldSizer } from "./field-handles.ts";

/** Where the gizmo stands: over the middle of the selection, on its top. */
export interface Grip {
  readonly centre: Vec3;
  /** The selection's first eave, level and of length 1, where it runs along neither ground axis. */
  readonly eave?: Vec3;
  /** Resize's and Edit shape's handles: they stand on the model, whatever the camera. */
  readonly fixed?: readonly Handle[];
}

/** A handle of Resize (ADR 31): it stands on the element `id` it sizes, of `building`. */
export type Sizer =
  /** A wall-line edge, in its middle: it goes along `outward`, which is level and 1 long. `length`
   * is how far the building reaches behind it. */
  | {
      readonly handle: "edge";
      readonly id: Id;
      readonly building: Id;
      readonly at: Vec3;
      readonly outward: Vec3;
      readonly length: number;
    }
  /** A wall-line corner: the two edges that meet in it, or one where they lie on one line, each
   * with its outward direction and how far the building reaches behind it. */
  | {
      readonly handle: "corner";
      readonly id: Id;
      readonly building: Id;
      readonly at: Vec3;
      readonly outward: readonly Vec3[];
      readonly lengths: readonly number[];
    }
  /** A roof face with a pitch, in its middle, `rise` above its low edge. */
  | {
      readonly handle: "pitch";
      readonly id: Id;
      readonly building: Id;
      readonly at: Vec3;
      readonly pitch: number;
      readonly rise: number;
    }
  /** A part, in the middle of its wall line on its eaves, `height` above what it stands on. */
  | {
      readonly handle: "eaveHeight";
      readonly id: Id;
      readonly building: Id;
      readonly at: Vec3;
      readonly height: number;
    };

/** A handle of Edit shape (ADR 31): a point, or an edge between its two points. */
export type EditHandle =
  | { readonly handle: "point"; readonly id: Id; readonly at: Vec3 }
  | {
      readonly handle: "line";
      readonly id: Id;
      readonly ends: readonly [Id, Id];
      readonly from: Vec3;
      readonly to: Vec3;
    };

export type Handle =
  | {
      readonly handle: "arrow";
      readonly axis: "x" | "z" | "eave";
      readonly from: Vec3;
      readonly to: Vec3;
    }
  /** Drawn as a square `size` out from its middle. */
  | { readonly handle: "free"; readonly at: Vec3; readonly size: number }
  | { readonly handle: "ring"; readonly centre: Vec3; readonly radius: number }
  | Sizer
  | EditHandle
  | OpeningHandle
  | RoofHandle
  | BalconySizer
  | GroundSizer
  | FieldSizer;

/** A handle shows only seen at least this far, in degrees, from end-on (ADR 31 *Shallow views*). */
const SHALLOW = 15;

/** An arrow's length and the ring's radius, as parts of how far the camera sees them from: about
 * one size on the canvas however near, in perspective or orthographic. */
const ARROW = 0.16;
const RING = 0.2;

/** Where an arrow starts, as a part of its length out from the middle. */
const FOOT = 0.3;

/** An eave within this many degrees of a ground axis is that axis's arrow. */
const ALIGNED = 1;

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const ground = (direction: Vec3): Vec3 => {
  const length = Math.hypot(direction[0], direction[2]);

  return [direction[0] / length, 0, direction[2] / length];
};

/** The level direction of the edge `id` from its start to its end; none where none is read. */
function directionOf(derived: Reading["derived"], id: Id): Vec3 | undefined {
  const edge = derived.get(id);

  if (edge?.kind !== "edge") return undefined;

  const [from, to] = [derived.get(edge.from), derived.get(edge.to)];

  return from?.kind === "point" && to?.kind === "point"
    ? ground([to.x - from.x, 0, to.z - from.z])
    : undefined;
}

/** Whether `direction` runs within the aligned angle of a ground axis. */
function aligned(direction: Vec3): boolean {
  const off = Math.abs(Math.atan2(direction[2], direction[0]) * (180 / Math.PI)) % 90;

  return Math.min(off, 90 - off) < ALIGNED;
}

/** The first eave of `reading`: its lowest face's with a base edge, from the edge's points. */
function eaveOf({ derived }: Reading): Vec3 | undefined {
  const bases = [...derived]
    .toSorted(([a], [b]) => a - b)
    .flatMap(([, value]) =>
      value.kind === "face" && value.baseEdge !== undefined ? [value.baseEdge] : [],
    );

  for (const base of bases) {
    const eave = directionOf(derived, base);

    if (eave !== undefined) return aligned(eave) ? undefined : eave;
  }

  return undefined;
}

/** Lowest and highest x, the top, lowest and highest z, widened as places are seen. */
class Extent {
  readonly bounds = [Infinity, -Infinity, 0, Infinity, -Infinity];

  /** Widens it to every place of `positions`, x, y and z in turn. */
  spread(positions: Float32Array): void {
    for (let at = 0; at < positions.length; at += 3)
      this.see(positions[at] ?? 0, positions[at + 1] ?? 0, positions[at + 2] ?? 0);
  }

  /** Widens it to the plan place `x`, `z`, `y` high. */
  see(x: number, y: number, z: number): void {
    const { bounds } = this;

    [bounds[0], bounds[1]] = [Math.min(bounds[0] ?? x, x), Math.max(bounds[1] ?? x, x)];
    bounds[2] = Math.max(bounds[2] ?? y, y);
    [bounds[3], bounds[4]] = [Math.min(bounds[3] ?? z, z), Math.max(bounds[4] ?? z, z)];
  }
}

/** A module's four corners on the roof, x, y, z; none where its face is gone. */
function cornersOf({ corner, across, up }: ModuleValues): readonly Vec3[] {
  if (corner === undefined || across === undefined || up === undefined) return [];

  const at = (a: number, u: number): Vec3 => [
    corner[0] + a * across[0] + u * up[0],
    corner[1] + a * across[1] + u * up[1],
    corner[2] + a * across[2] + u * up[2],
  ];

  return [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
}

/** `extent` widened to a point, or to a module's four corners on the roof, as it has no mesh. */
function seen(extent: Extent, value: Derived): void {
  if (value.kind === "point") extent.see(value.x, 0, value.z);
  else if (value.kind === "module") for (const [x, y, z] of cornersOf(value)) extent.see(x, y, z);
}

/** The extent of `reading`'s meshes and points, and of the modules `ids` name: a module's
 * reading carries its field's others. None where it has neither. A running bound, as a large
 * selection's vertices are too many to spread into one call. */
function extentOf({ meshes, derived }: Reading, ids: readonly Id[]): readonly number[] | undefined {
  const extent = new Extent();

  for (const { positions } of meshes.values()) extent.spread(positions);

  for (const [id, value] of derived)
    if (value.kind !== "module" || ids.includes(id)) seen(extent, value);

  return Number.isFinite(extent.bounds[0]) ? extent.bounds : undefined;
}

/** Where the gizmo stands for the selection `ids` that `reading` reads, a field's modules among
 * them; none where it has no extent. */
export function gripOf(reading: Reading, ids: readonly Id[]): Grip | undefined {
  const extent = extentOf(reading, ids);

  if (extent === undefined) return undefined;

  const [west = 0, east = 0, top = 0, north = 0, south = 0] = extent;
  const eave = eaveOf(reading);

  return {
    centre: [(west + east) / 2, top, (north + south) / 2],
    ...(eave !== undefined && { eave }),
  };
}

/** `grip` moved by `offset`, x and z. */
export const movedBy = (grip: Grip, [x, z]: readonly [number, number]): Grip => ({
  ...grip,
  centre: [grip.centre[0] + x, grip.centre[1], grip.centre[2] + z],
});

/** How far `camera` sees `at` from, in metres: an orthographic camera's view is as high as a
 * perspective one's at its distance, and its eye stands far back of that. */
const farFrom = (camera: Camera, at: Vec3): number =>
  camera.orthographic === true
    ? camera.distance
    : Math.hypot(...frameOf(camera).eye.map((v, i) => v - (at[i] ?? 0)));

/** Degrees between the line of sight to `at` and the ground. */
function sightElevation(camera: Camera, at: Vec3): number {
  const { eye } = frameOf(camera);
  const sight: Vec3 = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];

  return (Math.asin(Math.abs(sight[1]) / Math.hypot(...sight)) * 180) / Math.PI;
}

/** Whether `axis` is seen within the shallow angle of end-on from the camera. */
function endOn(camera: Camera, at: Vec3, axis: Vec3): boolean {
  const { eye } = frameOf(camera);
  const sight: Vec3 = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const lengthwise = Math.abs(sight[0] * axis[0] + sight[1] * axis[1] + sight[2] * axis[2]);

  return lengthwise / Math.hypot(...sight) > Math.cos(radians(SHALLOW));
}

const AXES: readonly (readonly ["x" | "z" | "eave", (grip: Grip) => Vec3 | undefined])[] = [
  ["x", () => [1, 0, 0]],
  ["z", () => [0, 0, 1]],
  ["eave", ({ eave }) => eave],
];

/** Move's arrows and free drag on `grip` as `camera` sees them, end-on ones hidden. */
function moveHandles(grip: Grip, camera: Camera): readonly Handle[] {
  const { centre } = grip;
  const length = ARROW * farFrom(camera, centre);
  const shown: Handle[] = [];

  for (const [axis, of] of AXES) {
    const direction = of(grip);

    if (direction === undefined || endOn(camera, centre, direction)) continue;

    const at = (part: number): Vec3 => [
      centre[0] + direction[0] * length * part,
      centre[1],
      centre[2] + direction[2] * length * part,
    ];

    // Out from the middle, which is the free drag's.
    shown.push({ handle: "arrow", axis, from: at(FOOT), to: at(1) });
  }

  if (sightElevation(camera, centre) >= SHALLOW)
    shown.push({ handle: "free", at: centre, size: length * FOOT * 0.6 });

  return shown;
}

/** The handles of `mode` on `grip` that `camera` shows. */
export function handlesOf(mode: string, grip: Grip | undefined, camera: Camera): readonly Handle[] {
  if (grip === undefined) return [];

  if (grip.fixed !== undefined) return grip.fixed;

  if (mode === "move") return moveHandles(grip, camera);

  if (mode !== "rotate" || sightElevation(camera, grip.centre) < SHALLOW) return [];

  const radius = RING * farFrom(camera, grip.centre);

  return [{ handle: "ring", centre: grip.centre, radius }];
}
