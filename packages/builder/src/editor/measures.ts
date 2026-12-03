// The inspector's lengths, position and turn (ADR 31 *Lengths*, *Position*, *Rotation*, #941): one
// selected building's or part's length and width as Resize's handles read them, and its middle
// where Move's gizmo stands. A typed one is the operation its handle's drag sends.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type { Engine, Id, Operation, Reading } from "@sunreye/scene";
import { isOnGround, type Picked } from "./filter.ts";
import { settingOf, type Settable } from "./entries.ts";
import { sharedPitch } from "./facts.ts";
import type { Inspected } from "./picking.ts";
import type { Picks } from "./picks.ts";
import { groundMiddle, isGround } from "./ground-handles.ts";
import { RoofChanging } from "./roof-change.ts";
import { placesOf, sizers } from "./sizing.ts";
import { stoodOn, type Stood } from "./stood.ts";

/** One selected building's or part's numbers beside the engine's values: metres. */
export interface Measured {
  readonly id: Id;
  /** How far it reaches behind its most easterly wall-line edge. */
  readonly length?: number;
  /** How far it reaches behind its most southerly wall-line edge. */
  readonly width?: number;
  /** The pitch its roof faces share; "mixed" where they differ. */
  readonly pitch?: number | "mixed";
  /** A building's eave height, where its parts share one. */
  readonly eaves?: number;
  /** The middle of its points' extent, east and south of the scene's origin: where Move's gizmo
   * stands, but for overhangs. */
  readonly east: number;
  readonly south: number;
}

/** What the inspector types beside the engine's values: `turn` is an angle to turn by. */
export type Measure = "length" | "width" | "east" | "south" | "turn" | "eaves";

type Sizer = ReturnType<typeof sizers>[number];

type Edge = Extract<Sizer, { readonly handle: "edge" }>;

interface Measures {
  readonly measured: Measured;
  readonly building: Id;
  readonly length?: Edge | undefined;
  readonly width?: Edge | undefined;
  /** The part a building's typed eave height is Resize's of: its first. */
  readonly part?: Id | undefined;
}

/** Outward directions closer than this go as far. */
const EVEN = 1e-9;

/** Whether `a` goes further along `axis` than `b`, or as far and reaches further. */
const beyond = (a: Edge, b: Edge, axis: 0 | 2): boolean =>
  a.outward[axis] > b.outward[axis] + EVEN ||
  (Math.abs(a.outward[axis] - b.outward[axis]) <= EVEN && a.length > b.length);

/** The edge handle that goes most along `axis`, x east or z south. */
function sideAlong(handles: readonly Sizer[], axis: 0 | 2): Edge | undefined {
  let side: Edge | undefined;

  for (const handle of handles)
    if (handle.handle === "edge" && (side === undefined || beyond(handle, side, axis)))
      side = handle;

  return side !== undefined && side.outward[axis] > EVEN ? side : undefined;
}

/** The middle of the extent of `reading`'s points, x and z: exact, where a mesh's corners are
 * single floats. */
function middleOf(reading: Reading): readonly [number, number] | undefined {
  const places = [...placesOf(reading).values()];

  if (places.length === 0) return undefined;

  const middle = (axis: 0 | 1): number => {
    const all = places.map((place) => place[axis]);

    return (Math.min(...all) + Math.max(...all)) / 2;
  };

  return [middle(0), middle(1)];
}

/** The one building, part or obstacle `selection` holds; none for anything else. */
function oneOf(selection: readonly Picked[]): Picked | undefined {
  const [one, ...more] = selection;
  const kinds: readonly Picked["kind"][] = ["building", "part"];
  const measured = one !== undefined && (kinds.includes(one.kind) || isOnGround(one.kind));

  return more.length === 0 && measured ? one : undefined;
}

/** What stands on the ground measures: its middle, which a typed place moves and a turn turns
 * about. */
function grounded(engine: Pick<Engine, "read">, id: Id): Measures | undefined {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  if (!isGround(value)) return undefined;

  const [east, south] = groundMiddle(value);

  return { building: id, measured: { id, east, south } };
}

/** A building's eave height its parts off its roof faces share, and the first of them; none where
 * they differ. A dormer's eaves are on its face. */
function eavesOf(
  reading: Reading,
  onFace: (part: Id) => boolean,
): { readonly eaves: number; readonly part: Id } | undefined {
  const parts = [...reading.derived].flatMap(([id, value]) =>
    value.kind === "part" && !onFace(id) ? [{ part: id, eaves: value.eaveHeight }] : [],
  );

  const [first] = parts;

  return first && parts.every(({ eaves }) => Math.abs(eaves - first.eaves) <= EVEN)
    ? first
    : undefined;
}

/** What `stood` measures of `one`: its sides by Resize's handles and its middle. */
function measuredOn(
  stood: Stood,
  one: Picked,
  onFace: (part: Id) => boolean,
): Measures | undefined {
  const reading = one.kind === "building" ? stood.all : stood.parts.get(one.id);
  const centre = reading && middleOf(reading);

  if (reading === undefined || centre === undefined) return undefined;

  const handles = sizers(stood);
  const [length, width] = [sideAlong(handles, 0), sideAlong(handles, 2)];

  const pitch = sharedPitch(
    [...reading.derived.values()].flatMap((v) => (v.kind === "face" ? [v.pitch] : [])),
  );

  const eaves = one.kind === "building" ? eavesOf(reading, onFace) : undefined;

  return {
    building: stood.building,
    length,
    width,
    part: eaves?.part,
    measured: {
      id: one.id,
      ...sidesOf(length, width),
      ...(eaves && { eaves: eaves.eaves }),
      ...(pitch !== undefined && { pitch }),
      east: centre[0],
      south: centre[1],
    },
  };
}

/** The lengths of the sides measured, where there are any. */
const sidesOf = (length: Edge | undefined, width: Edge | undefined): Partial<Measured> => ({
  ...(length && { length: length.length }),
  ...(width && { width: width.length }),
});

/** A building's length and width as the inspector shows them: none where it has none. */
export function footprintOf(
  engine: Pick<Engine, "read">,
  building: Id,
): readonly [number, number] | undefined {
  const stood = stoodOn(engine, building, building);
  // Only its sides are wanted: no part is asked whether it stands on a face.
  const measured = stood && measuredOn(stood, { id: building, kind: "building" }, () => false);
  const { length, width } = measured?.measured ?? {};

  return length === undefined || width === undefined ? undefined : [length, width];
}

function measuresOf(engine: Pick<Engine, "read">, picks: Picks): Measures | undefined {
  const one = oneOf(picks.picked);

  if (one !== undefined && isOnGround(one.kind)) return grounded(engine, one.id);

  const building = one && picks.known.buildingOf(one.id);
  const stood = one && building !== undefined ? stoodOn(engine, building, one.id) : undefined;

  const onFace = (part: Id): boolean => {
    const standing = picks.known.elementOf(part)?.standing;

    return standing !== undefined && standing !== "ground" && "face" in standing;
  };

  return one && stood && measuredOn(stood, one, onFace);
}

/** A building's eave height typed: Resize's of its first part, which a ready roof's recipe
 * lifts whole. */
const raised = ({ building, part }: Measures, value: number): Operation | undefined =>
  part === undefined
    ? undefined
    : { op: "resize", id: building, handle: "eaveHeight", part, value };

/** The selection's measures, read once per selection the picks show: never during a drag, whose
 * previews change no selection. */
export class Measuring {
  readonly #engine: Pick<Engine, "read">;
  readonly #picks: Picks;
  readonly #changing: RoofChanging;
  #for: readonly Inspected[] | undefined;
  #measures: Measures | undefined;

  constructor(engine: Pick<Engine, "begin" | "cancel" | "read">, picks: Picks) {
    this.#engine = engine;
    this.#picks = picks;
    this.#changing = new RoofChanging(engine);
  }

  /** The roof change that waits for a yes, and how many modules it would remove. */
  get asked(): RoofChanging["asked"] {
    return this.#changing.asked;
  }

  /** What shows of the selection the picks show now. */
  get measured(): Measured | undefined {
    const { inspected } = this.#picks.shown;

    if (inspected !== this.#for) {
      this.#for = inspected;
      this.#measures = measuresOf(this.#engine, this.#picks);
    }

    return this.#measures?.measured;
  }

  /** The operation a typed `entry` is, an element's number or a roof changed; none where it sets
   * nothing, or a roof change waits for a yes. */
  setting(entry: Settable): Operation | undefined {
    return this.#changing.of(entry, (rest) =>
      settingOf(rest, (id, field, value) => this.operationOf(id, field, value), this.#picks.known),
    );
  }

  /** The operation that gives `id`'s `field` the `value` typed; none where it is not measured. */
  operationOf(id: Id, field: Measure, value: number): Operation | undefined {
    const measures = this.measured?.id === id ? this.#measures : undefined;

    if (measures === undefined) return undefined;

    const { measured, building } = measures;
    const ids = [id];

    if (field === "turn")
      return { op: "rotate", ids, centre: [measured.east, measured.south], angle: value };

    if (field === "east") return { op: "move", ids, offset: [value - measured.east, 0] };

    if (field === "south") return { op: "move", ids, offset: [0, value - measured.south] };

    if (field === "eaves") return raised(measures, value);

    const side = measures[field];

    return (
      side && {
        op: "resize",
        id: building,
        handle: "edge",
        edge: side.id,
        value: value - side.length,
      }
    );
  }
}
