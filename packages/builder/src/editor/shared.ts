// What several selected objects share (ADR 35 *The inspector*, #1026): the values `set` takes for
// all of them, each shown once, "gemischt" where they differ, and typed once as one `set` of every
// id. Only objects of one kind share: a roof face and an opening have no value in common.
import type { Derived, Id } from "@sunreye/scene";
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

type Of<K extends Derived["kind"]> = Extract<Derived, { readonly kind: K }>;

/** Those of `all` of `kind`. */
const of = <K extends Derived["kind"]>(all: readonly Derived[], kind: K): Of<K>[] =>
  all.filter((each): each is Of<K> => each.kind === kind);

/** What objects of each kind that shares have in common, read from their values: only what `set`
 * takes for all of them at once. None where they share nothing. */
const READERS = {
  part: (all: readonly Derived[]) => {
    const parts = of(all, "part");

    return {
      kind: "part" as const,
      roofColour: sameOf(parts.map(({ roofColour }) => roofColour)),
      wallColour: sameOf(parts.map(({ wallColour }) => wallColour)),
      open: sameOf(parts.map(({ open }) => open ?? false)),
    };
  },
  face: (all: readonly Derived[]) => {
    const faces = of(all, "face");

    return {
      kind: "face" as const,
      covering: sameOf(faces.map(({ covering }) => covering)),
      pitchConfirmed: sameOf(faces.map(({ pitchConfirmed }) => pitchConfirmed ?? false)),
      setback: sameOf(faces.map(({ setback }) => setback)),
    };
  },
  // A garage door has no glass, so no light: openings share one only where all have one.
  opening: (all: readonly Derived[]) => {
    const lights = of(all, "opening").map(({ light }) => light);

    return lights.includes(undefined)
      ? undefined
      : { kind: "opening" as const, light: sameOf(lights) };
  },
  groundSurface: (all: readonly Derived[]) => ({
    kind: "groundSurface" as const,
    finish: sameOf(of(all, "groundSurface").map(({ surface }) => surface.finish)),
  }),
  fence: (all: readonly Derived[]) => ({
    kind: "fence" as const,
    finish: sameOf(of(all, "fence").map(({ fence }) => fence.finish)),
  }),
  carPlace: (all: readonly Derived[]) => ({
    kind: "carPlace" as const,
    colour: sameOf(of(all, "carPlace").map(({ place }) => place.colour)),
  }),
  module: (all: readonly Derived[]) => ({
    kind: "module" as const,
    orientation: sameOf(of(all, "module").map(({ orientation }) => orientation)),
  }),
  moduleField: (all: readonly Derived[]) => {
    const fields = of(all, "moduleField");

    return {
      kind: "moduleField" as const,
      moduleType: sameOf(fields.map(({ moduleType }) => moduleType)),
      orientation: sameOf(fields.map(({ orientation }) => orientation)),
    };
  },
  rackField: (all: readonly Derived[]) => {
    const racks = of(all, "rackField");

    return {
      kind: "rackField" as const,
      moduleType: sameOf(racks.map(({ moduleType }) => moduleType)),
      orientation: sameOf(racks.map(({ orientation }) => orientation)),
      backToBack: sameOf(racks.map(({ backToBack }) => backToBack)),
      tilt: sameOf(racks.map(({ tilt }) => tilt)),
      spacing: sameOf(racks.map(({ spacing }) => spacing)),
    };
  },
};

type Sharing = keyof typeof READERS;

/** The values `set` takes for every one of `ids`, which are of one kind. */
export type Shared = NonNullable<ReturnType<(typeof READERS)[keyof typeof READERS]>> & {
  readonly ids: readonly Id[];
};

const isSharing = (kind: string): kind is Sharing => kind in READERS;

/** What the several objects `inspected` share; none for one object, for objects of different kinds
 * and for kinds that share nothing. */
export function sharedOf(inspected: readonly Readonly<Inspected>[]): Shared | undefined {
  const all = inspected.flatMap(({ values }) => (values === undefined ? [] : [values]));
  const kind = all[0]?.kind;

  if (all.length < 2 || all.length !== inspected.length || kind === undefined) return undefined;

  if (!isSharing(kind) || all.some((each) => each.kind !== kind)) return undefined;

  const shared = READERS[kind](all);

  return shared && { ...shared, ids: inspected.map(({ id }) => id) };
}
