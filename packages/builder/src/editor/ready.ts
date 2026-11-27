// Ready shapes (ADR 35 *Ready shapes*, #928): a ready roof from the Buildings level's add list,
// placed in the first free place at its default size, and a ready dormer from a sloped roof
// face's menu, standing where the face was clicked. What each made is selected.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Operation, Ray, ReadyDormer, ReadyRoof } from "@sunreye/scene";
import type { Picked } from "./filter.ts";
import type { Known } from "./known.ts";

/** The ready roofs, as the add list shows them. */
export const READY_ROOFS: readonly ReadyRoof[] = [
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

/** The ready dormers, as a face's menu shows them. */
export const READY_DORMERS: readonly ReadyDormer[] = [
  "schleppgaube",
  "satteldachgaube",
  "walmgaube",
  "flachdachgaube",
  "zwerchhaus",
];

/** A ready dormer from the menu, by what it asks for. */
export type Dormered = `dormer.${ReadyDormer}`;

/** A ready shape asked for: a roof from the add list, a dormer from the menu. */
export type Ready = `roof.${ReadyRoof}` | Dormered;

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

/** Where a right click struck a sloped roof face: a dormer from the menu stands there. */
interface Spot {
  readonly face: Id;
  readonly middle: readonly [number, number];
}

/** What ready shapes reach of the editor. */
export interface Readying {
  readonly engine: Pick<Engine, "apply" | "pick" | "read">;
  readonly known: Known;
}

/** The face's pitch, read; none where it is no face. */
function pitchOf(engine: Readying["engine"], face: Id): number | undefined {
  const reading = engine.read([face]);
  const value = "refused" in reading ? undefined : reading.derived.get(face);

  return value?.kind === "face" ? value.pitch : undefined;
}

export class Readies {
  readonly #reach: Readying;
  #spot: Spot | undefined;

  constructor(reach: Readying) {
    this.#reach = reach;
  }

  /** A right click along `ray` where parts are picked: on a sloped roof face it offers the
   * ready dormers. */
  menu(ray: Ray, parts: boolean): readonly { readonly action: Dormered }[] {
    const hit = parts ? this.#reach.engine.pick(ray) : null;

    const face =
      hit instanceof Object && !("refused" in hit) && hit.kind === "face" ? hit : undefined;

    const sloped = face !== undefined && (pitchOf(this.#reach.engine, face.id) ?? 0) > 0;

    this.#spot = sloped ? { face: face.id, middle: [face.at[0], face.at[2]] } : undefined;

    return sloped ? READY_DORMERS.map((dormer) => ({ action: `dormer.${dormer}` as const })) : [];
  }

  /** Whether `ready` is offered: a roof always, a dormer where the menu offered it. */
  offers(ready: Ready): boolean {
    return ROOFS.has(ready) || this.#spot !== undefined;
  }

  /** The operation placing `ready`; none for a dormer the menu did not offer. */
  operationOf(ready: Ready): Operation | undefined {
    const roof = ROOFS.get(ready);

    if (roof !== undefined) return { op: "placeRoof", roof, corner: this.#corner(), ...ROOF };

    const dormer = DORMERS.get(ready);
    const spot = this.#spot;

    this.#spot = undefined;

    return dormer === undefined || spot === undefined
      ? undefined
      : { op: "placeDormer", dormer, face: spot.face, middle: spot.middle, ...DORMER };
  }

  /** The north-west corner of the first free place: centred on the origin in an empty scene,
   * else 1 m east past every building there. */
  #corner(): readonly [number, number] {
    const east = this.#reach.known.eastOf(this.#reach.engine);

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
