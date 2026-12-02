// Ready shapes (ADR 35 *Ready shapes*, #928): a ready roof from the Buildings level's add list,
// placed in the first free place at its default size, or from the ground's menu, centred where
// the ground was clicked; a ready dormer from a sloped roof face's menu, standing where the face
// was clicked, or from the add list, in the middle of the one sloped face selected. What each
// made is selected.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type {
  Answer,
  Engine,
  Hit,
  Id,
  Operation,
  Ray,
  ReadyDormer,
  ReadyRoof,
} from "@sunreye/scene";
import { onGround } from "./camera.ts";
import type { Filter, Mode, Picked } from "./filter.ts";
import type { Known } from "./known.ts";
import type { Inspected } from "./picking.ts";
import { middleOf, type Flat } from "./sizing.ts";

/** The ready roofs, as the add list shows them. */
const READY_ROOFS: readonly ReadyRoof[] = [
  "satteldach",
  "pultdach",
  "flachdach",
  "walmdach",
  "zeltdach",
  "mansarddach",
  "mansardwalmdach",
  "tonnendach",
  "versetztesPultdach",
  "sheddach",
  "schmetterlingsdach",
  "schleppdach",
  "flachdachMitAttika",
  "krueppelwalmdach",
];

/** The ready dormers, as a face's menu and the add list show them. */
const READY_DORMERS: readonly ReadyDormer[] = [
  "schleppgaube",
  "satteldachgaube",
  "walmgaube",
  "flachdachgaube",
  "zwerchhaus",
];

/** A ready shape asked for: a roof or a dormer, from the add list or the menu. */
export type Ready = `roof.${ReadyRoof}` | `dormer.${ReadyDormer}`;

/** The ready roofs and dormers by what each asks for, in the lists' and the menu's order. */
export const ROOF_ACTIONS = READY_ROOFS.map((roof) => `roof.${roof}` as const);

export const DORMER_ACTIONS = READY_DORMERS.map((dormer) => `dormer.${dormer}` as const);

const ROOF_ITEMS = ROOF_ACTIONS.map((action) => ({ action }));

const DORMER_ITEMS = DORMER_ACTIONS.map((action) => ({ action }));

/** The modes that draw on the ground: a filter offering one offers the ready roofs there. */
const DRAWING: ReadonlySet<Mode> = new Set(["line", "rectangle", "roofFromLines"]);

const ROOFS = new Map(READY_ROOFS.map((roof) => [`roof.${roof}`, roof]));

const DORMERS = new Map(READY_DORMERS.map((dormer) => [`dormer.${dormer}`, dormer]));

export const isReady = (action: string): action is Ready =>
  ROOFS.has(action) || DORMERS.has(action);

/** A ready roof's size until it is resized: 10 m by 8 m, its eaves 3 m high, its top 7 m. */
const ROOF = { width: 10, depth: 8, eaveHeight: 3, top: 7 } as const;

/** A ready dormer's size: 2 m across its face, 1.5 m up it. */
const DORMER = { width: 2, depth: 1.5 } as const;

/** Metres between a ready roof's walls and the buildings already there. */
const CLEAR = 1;

/** Where a dormer stands on a sloped roof face. */
interface OnFace {
  readonly face: Id;
  readonly middle: Flat;
}

/** Where the menu's right click struck: a sloped roof face, or the ground a roof is centred on. */
type Spot = OnFace | { readonly ground: Flat };

export interface Readying {
  readonly engine: Pick<Engine, "apply" | "read">;
  readonly known: Known;
}

/** The face's pitch, read; none where it is no face. */
function pitchOf(engine: Readying["engine"], face: Id): number | undefined {
  const reading = engine.read([face]);
  const value = "refused" in reading ? undefined : reading.derived.get(face);

  return value?.kind === "face" ? value.pitch : undefined;
}

/** Where `ray` struck the ground, where `filter` draws: a ready roof is centred there. */
function groundOf(ray: Ray, { modes }: Filter, crossing: boolean): Spot | undefined {
  const ground = crossing || modes.some((mode) => DRAWING.has(mode)) ? onGround(ray) : undefined;

  return ground === undefined ? undefined : { ground };
}

/** The one sloped roof face `inspected` holds; none for anything else. */
export function slopedOf(inspected: readonly Inspected[]): Id | undefined {
  const [only] = inspected;

  return inspected.length === 1 && only?.values?.kind === "face" && only.values.pitch > 0
    ? only.id
    : undefined;
}

/** Where a dormer stands on `face` from the add list: the middle of its mesh. */
function middleOn(engine: Readying["engine"], face: Id): OnFace | undefined {
  const reading = engine.read([face]);
  const mesh = "refused" in reading ? undefined : reading.meshes.get(face);
  const at = mesh === undefined ? undefined : middleOf(mesh)?.at;

  return at === undefined ? undefined : { face, middle: [at[0], at[2]] };
}

export class Readies {
  readonly #reach: Readying;
  #spot: Spot | undefined;

  constructor(reach: Readying) {
    this.#reach = reach;
  }

  /** A right click along `ray` under `filter` that `struck` what it did: on a sloped roof face
   * where parts are picked it offers the ready dormers, on empty ground where the filter draws
   * the ready roofs; where `crossing`, a host with levels, on any level's empty ground. */
  menu(
    struck: Hit | undefined,
    ray: Ray,
    filter: Filter,
    crossing: boolean,
  ): readonly { readonly action: Ready }[] {
    this.#spot =
      struck === undefined ? groundOf(ray, filter, crossing) : this.#faceOf(struck, filter);

    if (this.#spot === undefined) return [];

    return "face" in this.#spot ? DORMER_ITEMS : ROOF_ITEMS;
  }

  /** Where a dormer from the menu stands on what `hit` struck: a sloped roof face, where parts
   * are picked. */
  #faceOf({ kind, id, at }: Hit, { pickable }: Filter): OnFace | undefined {
    if (kind !== "face" || !pickable.includes("part")) return undefined;

    return (pitchOf(this.#reach.engine, id) ?? 0) > 0
      ? { face: id, middle: [at[0], at[2]] }
      : undefined;
  }

  /** Whether `ready` is offered: a roof always, a dormer where the open `menu` offered it or on
   * the one sloped face `selected`. */
  offers(ready: Ready, menu: boolean, selected: Id | undefined): boolean {
    return ROOFS.has(ready) || (menu && this.#spot !== undefined) || selected !== undefined;
  }

  /** The operation placing `ready`, chosen from the menu or else from the add list, a dormer on
   * the one sloped face `selected`; none for a dormer with no face to stand on. */
  operationOf(ready: Ready, menu: boolean, selected: Id | undefined): Operation | undefined {
    const spot = menu ? this.#spot : undefined;
    const roof = ROOFS.get(ready);

    this.#spot = undefined;

    if (roof !== undefined) return { op: "placeRoof", roof, corner: this.#corner(spot), ...ROOF };

    const dormer = DORMERS.get(ready);
    const engine = this.#reach.engine;
    const fromList = selected === undefined ? undefined : middleOn(engine, selected);
    const on = spot !== undefined && "face" in spot ? spot : fromList;

    return dormer === undefined || on === undefined
      ? undefined
      : { op: "placeDormer", dormer, face: on.face, middle: on.middle, ...DORMER };
  }

  /** The north-west corner of a ready roof: centred on the ground the menu was opened on; else
   * the first free place, centred on the origin in an empty scene, else 1 m east past every
   * building there. */
  #corner(spot: Spot | undefined): readonly [number, number] {
    if (spot !== undefined && "ground" in spot)
      return [spot.ground[0] - ROOF.width / 2, spot.ground[1] - ROOF.depth / 2];

    const east = this.#reach.known.eastOf();

    return [east === undefined ? -ROOF.width / 2 : east + CLEAR, -ROOF.depth / 2];
  }
}

/** What a placing made, to select: the new building, or the dormer's part. */
export function madeBy({ created, changed }: Answer): readonly Picked[] {
  const building = created.find((id) => !changed.derived.has(id));

  if (building !== undefined) return [{ id: building, kind: "building" }];

  const part = created.find((id) => changed.derived.get(id)?.kind === "part");

  return part === undefined ? [] : [{ id: part, kind: "part" }];
}
