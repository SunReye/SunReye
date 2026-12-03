// Ready dormers (ADR 35 *Ready shapes*, #928): from a sloped roof face's menu, standing where the
// face was clicked, or from the add list, in the middle of the one sloped face selected; what it
// made is selected. A ready roof is no longer added: Gebäude zeichnen stands one and the roof
// chooser changes it (ADR 35 *The roof chooser*, #1035).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Hit, Id, Operation, ReadyDormer } from "@sunreye/scene";
import type { Filter, Picked } from "./filter.ts";
import type { Inspected } from "./picking.ts";
import { middleOf, type Flat } from "./sizing.ts";

/** The ready dormers, as a face's menu and the add list show them. */
const READY_DORMERS: readonly ReadyDormer[] = [
  "schleppgaube",
  "satteldachgaube",
  "walmgaube",
  "flachdachgaube",
  "zwerchhaus",
];

/** A ready dormer asked for, from the add list or the menu. */
export type Ready = `dormer.${ReadyDormer}`;

/** The ready dormers by what each asks for, in the lists' and the menu's order. */
export const DORMER_ACTIONS = READY_DORMERS.map((dormer) => `dormer.${dormer}` as const);

const DORMER_ITEMS = DORMER_ACTIONS.map((action) => ({ action }));

const DORMERS = new Map(READY_DORMERS.map((dormer) => [`dormer.${dormer}`, dormer]));

export const isReady = (action: string): action is Ready => DORMERS.has(action);

/** A ready dormer's size: 2 m across its face, 1.5 m up it. */
const DORMER = { width: 2, depth: 1.5 } as const;

/** Where a dormer stands on a sloped roof face. */
interface OnFace {
  readonly face: Id;
  readonly middle: Flat;
}

export interface Readying {
  readonly engine: Pick<Engine, "apply" | "read">;
}

/** The face's pitch, read; none where it is no face. */
function pitchOf(engine: Readying["engine"], face: Id): number | undefined {
  const reading = engine.read([face]);
  const value = "refused" in reading ? undefined : reading.derived.get(face);

  return value?.kind === "face" ? value.pitch : undefined;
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
  #spot: OnFace | undefined;

  constructor(reach: Readying) {
    this.#reach = reach;
  }

  /** A right click that `struck` what it did: on a sloped roof face where parts are picked it
   * offers the ready dormers. */
  menu(struck: Hit | undefined, filter: Filter): readonly { readonly action: Ready }[] {
    this.#spot = struck === undefined ? undefined : this.#faceOf(struck, filter);

    return this.#spot === undefined ? [] : DORMER_ITEMS;
  }

  /** Where a dormer from the menu stands on what `hit` struck: a sloped roof face, where parts
   * are picked. */
  #faceOf({ kind, id, at }: Hit, { pickable }: Filter): OnFace | undefined {
    if (kind !== "face" || !pickable.includes("part")) return undefined;

    return (pitchOf(this.#reach.engine, id) ?? 0) > 0
      ? { face: id, middle: [at[0], at[2]] }
      : undefined;
  }

  /** Whether `ready` is offered: where the open `menu` offered it or on the one sloped face
   * `selected`. */
  offers(menu: boolean, selected: Id | undefined): boolean {
    return (menu && this.#spot !== undefined) || selected !== undefined;
  }

  /** The operation placing `ready`, chosen from the menu or else from the add list, on the one
   * sloped face `selected`; none for a dormer with no face to stand on. */
  operationOf(ready: Ready, menu: boolean, selected: Id | undefined): Operation | undefined {
    const spot = menu ? this.#spot : undefined;

    this.#spot = undefined;

    const dormer = DORMERS.get(ready);
    const fromList = selected === undefined ? undefined : middleOn(this.#reach.engine, selected);
    const on = spot ?? fromList;

    return dormer === undefined || on === undefined
      ? undefined
      : { op: "placeDormer", dormer, face: on.face, middle: on.middle, ...DORMER };
  }
}

/** What a placing made, to select: the new building, or the dormer's part. */
export function madeBy({ created, changed }: Answer): readonly Picked[] {
  const building = created.find((id) => !changed.derived.has(id));

  if (building !== undefined) return [{ id: building, kind: "building" }];

  const part = created.find((id) => changed.derived.get(id)?.kind === "part");

  return part === undefined ? [] : [{ id: part, kind: "part" }];
}
