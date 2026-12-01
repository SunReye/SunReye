// Resize's handles on a module field (ADR 34 *Fields*, #958): one in the middle of each side of
// the extent its modules cover on their face, going out along the roof. A drag pulls that side
// out by as far as the pointer went, or in; the engine fills what it gains and deletes what is
// no longer wholly inside. Loads no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { FieldHandle, Id, Reading } from "@sunreye/scene";
import type { Ray, Vec3 } from "./camera.ts";
import type { Mode } from "./filter.ts";
import type { Gesture } from "./gesture.ts";
import { gone } from "./sizes.ts";

export type Side = FieldHandle["side"];

/** A handle on the side `side` of the field `id`, at `at`, pulled out along `axis`. */
export interface FieldSizer {
  readonly handle: "fieldLeft" | "fieldRight" | "fieldBottom" | "fieldTop";
  readonly id: Id;
  readonly side: Side;
  readonly at: Vec3;
  readonly axis: Vec3;
}

const HANDLES = {
  left: "fieldLeft",
  right: "fieldRight",
  bottom: "fieldBottom",
  top: "fieldTop",
} as const;

const NAMES = new Set<string>(Object.values(HANDLES));

/** Whether `handle` is one of a field's. */
export const onField = (handle: { readonly handle: string }): handle is FieldSizer =>
  NAMES.has(handle.handle);

const plus = (a: Vec3, b: Vec3, by = 1): Vec3 => [
  a[0] + b[0] * by,
  a[1] + b[1] * by,
  a[2] + b[2] * by,
];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function unit(of: Vec3): Vec3 {
  const long = Math.hypot(...of);

  return [of[0] / long, of[1] / long, of[2] / long];
}

/** A module on the roof: from `corner` its sides run `across` and `up`. */
interface Lying {
  readonly corner: Vec3;
  readonly across: Vec3;
  readonly up: Vec3;
}

/** The modules of field `id` that `reading` places on their face. */
const placed = ({ derived }: Reading, id: Id): readonly Lying[] =>
  [...derived.values()].flatMap(({ kind, ...value }) => {
    if (kind !== "module" || !("field" in value) || value.field !== id) return [];

    const { corner, across, up } = value;

    return corner === undefined || across === undefined || up === undefined
      ? []
      : [{ corner, across, up }];
  });

const out = (by: Vec3): Vec3 => [-by[0], -by[1], -by[2]];

/** Lowest and highest across and up of `modules`' corners from `origin`, along `across` and `up`. */
function extentOf(
  modules: readonly Lying[],
  origin: Vec3,
  [across, up]: readonly [Vec3, Vec3],
): readonly [number, number, number, number] {
  const bounds: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];

  for (const module of modules)
    for (const [a, u] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const corner = plus(plus(module.corner, module.across, a), module.up, u);
      const from: Vec3 = [corner[0] - origin[0], corner[1] - origin[1], corner[2] - origin[2]];

      [bounds[0], bounds[1]] = [
        Math.min(bounds[0], dot(from, across)),
        Math.max(bounds[1], dot(from, across)),
      ];
      [bounds[2], bounds[3]] = [
        Math.min(bounds[2], dot(from, up)),
        Math.max(bounds[3], dot(from, up)),
      ];
    }

  return bounds;
}

/** Resize's handles on the one field `ids` name, from its modules as `reading` reads them; none
 * in another mode, for anything else, a field whose face is gone or a field on a railing: it is
 * one row along its side and takes no pull (ADR 35). */
export function fieldHandles(
  mode: Mode,
  ids: readonly Id[],
  reading: Reading,
): readonly FieldSizer[] | undefined {
  const [id] = ids;

  if (mode !== "resize" || id === undefined || ids.length > 1) return undefined;

  const field = reading.derived.get(id);

  if (field?.kind !== "moduleField" || field.carrier.kind !== "roofFace") return undefined;

  const modules = placed(reading, id);
  const [first] = modules;

  if (first === undefined) return [];

  const axes = [unit(first.across), unit(first.up)] as const;
  const [west, east, south, north] = extentOf(modules, first.corner, axes);
  const at = (a: number, u: number): Vec3 => plus(plus(first.corner, axes[0], a), axes[1], u);
  const [middle, centre] = [(west + east) / 2, (south + north) / 2];

  const sides: readonly [Side, Vec3, Vec3][] = [
    ["left", at(west, centre), out(axes[0])],
    ["right", at(east, centre), axes[0]],
    ["bottom", at(middle, south), out(axes[1])],
    ["top", at(middle, north), axes[1]],
  ];

  return sides.map(([side, place, axis]) => ({ handle: HANDLES[side], id, side, at: place, axis }));
}

/** The gesture of a press on a field's `handle` along `ray`: its side pulled out by as far as the
 * pointer went along the handle's axis, in under zero. */
export function fieldGesture(handle: FieldSizer, ray: Ray): Gesture {
  const went = gone(ray, handle.at, handle.axis);

  return {
    names: ["distance"],
    start: [0],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [by];
    },
    operation: ([value = 0]) => ({
      op: "resize",
      id: handle.id,
      handle: "field",
      side: handle.side,
      value,
    }),
  };
}
