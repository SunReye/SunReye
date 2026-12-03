// What several selected objects share (ADR 35 *The inspector*, #1026): the values `set` takes for
// all of them, each shown once, "gemischt" where they differ, and typed once as one `set` of every
// id. Only objects of one kind share: a roof face and an opening have no value in common.
import type { Covering, Id, Light } from "@sunreye/scene";
import type { Inspected } from "./picking.ts";

/** One value of several objects: the one they all have, or that they differ. */
export interface Same<T> {
  readonly mixed: boolean;
  /** The common value; none where they differ or all have none. */
  readonly value?: T;
}

/** The common value of `values`, or mixed. */
function sameOf<T>(values: readonly (T | undefined)[]): Same<T> {
  const [first] = values;

  if (values.some((each) => each !== first)) return { mixed: true };

  return first === undefined ? { mixed: false } : { mixed: false, value: first };
}

/** The values `set` takes for every one of `ids`, which are of one kind. */
export type Shared =
  | {
      readonly kind: "part";
      readonly ids: readonly Id[];
      readonly roofColour: Same<string>;
      readonly wallColour: Same<string>;
      readonly open: Same<boolean>;
    }
  | {
      readonly kind: "face";
      readonly ids: readonly Id[];
      readonly covering: Same<Covering>;
      readonly pitchConfirmed: Same<boolean>;
    }
  | { readonly kind: "opening"; readonly ids: readonly Id[]; readonly light: Same<Light> }
  | {
      readonly kind: "groundSurface" | "fence";
      readonly ids: readonly Id[];
      readonly finish: Same<string>;
    };

/** What the several objects `inspected` share; none for one object, for objects of different kinds
 * and for kinds that share nothing. */
export function sharedOf(inspected: readonly Readonly<Inspected>[]): Shared | undefined {
  const ids = inspected.map(({ id }) => id);
  const all = inspected.flatMap(({ values }) => (values === undefined ? [] : [values]));

  if (all.length < 2 || all.length !== inspected.length) return undefined;

  const parts = all.filter((each) => each.kind === "part");

  if (parts.length === all.length)
    return {
      kind: "part",
      ids,
      roofColour: sameOf(parts.map(({ roofColour }) => roofColour)),
      wallColour: sameOf(parts.map(({ wallColour }) => wallColour)),
      open: sameOf(parts.map(({ open }) => open ?? false)),
    };

  const faces = all.filter((each) => each.kind === "face");

  if (faces.length === all.length)
    return {
      kind: "face",
      ids,
      covering: sameOf(faces.map(({ covering }) => covering)),
      pitchConfirmed: sameOf(faces.map(({ pitchConfirmed }) => pitchConfirmed ?? false)),
    };

  const openings = all.filter((each) => each.kind === "opening");

  if (openings.length === all.length && openings.every(({ light }) => light !== undefined))
    return { kind: "opening", ids, light: sameOf(openings.map(({ light }) => light)) };

  const surfaces = all.filter((each) => each.kind === "groundSurface");

  if (surfaces.length === all.length)
    return {
      kind: "groundSurface",
      ids,
      finish: sameOf(surfaces.map(({ surface }) => surface.finish)),
    };

  const fences = all.filter((each) => each.kind === "fence");

  return fences.length === all.length
    ? { kind: "fence", ids, finish: sameOf(fences.map(({ fence }) => fence.finish)) }
    : undefined;
}
