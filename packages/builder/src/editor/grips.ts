// Where the mode's handles stand (ADR 31, #924, #925), read from the engine for the selection
// once after each answer. Move's and Rotate's gizmo stands over the selection; Resize's and Edit
// shape's handles stand on the one selected object, and follow a drag's previews, as the engine
// refuses reads while one runs. A selected opening, balcony or obstacle has handles of its own in
// mode.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, BalconyValues, Derived, Engine, Id, Reading } from "@sunreye/scene";
import { balconyHandles } from "./balcony-handles.ts";
import { EDIT_POINTS, type Mode } from "./filter.ts";
import { gripOf, type Grip, type Handle } from "./gizmo.ts";
import { editHandles } from "./edit-shape-handles.ts";
import { obstacleHandles, type ObstacleValue } from "./obstacle-handles.ts";
import { openingHandles, type Opening } from "./opening-handles.ts";
import type { Picks } from "./picks.ts";
import { sizers } from "./sizing.ts";
import { folded, stoodOn, type Stood } from "./stood.ts";

/** The modes whose handles stand on the one selected object, and what makes them. */
const STANDING: Partial<Record<Mode, (stood: Stood) => readonly Handle[]>> = {
  resize: sizers,
  [EDIT_POINTS]: editHandles,
};

/** Handles made of what they stand on, and made anew of it as a preview's answer leaves it. */
interface Following {
  readonly handles: readonly Handle[];
  readonly fold: (answer: Answer) => Following;
}

function following<On>(
  on: On,
  fold: (on: On, answer: Answer) => On,
  handles: (on: On) => readonly Handle[],
): Following {
  return {
    handles: handles(on),
    fold: (answer) => following(fold(on, answer), fold, handles),
  };
}

/** What has handles of its own: an item on a wall, or an obstacle. */
type Own = Opening | BalconyValues | ObstacleValue;

const OWN = new Set<string>(["opening", "balcony", "obstacle"] satisfies Own["kind"][]);

const isOwn = (value: Derived | undefined): value is Own =>
  value !== undefined && OWN.has(value.kind);

/** The one item `ids` name, an opening, a balcony or an obstacle, as `reading` reads it; none for
 * anything else. */
function itemOf(
  { derived }: Reading,
  ids: readonly Id[],
): { readonly id: Id; readonly value: Own } | undefined {
  const [id] = ids;
  const value = id === undefined || ids.length > 1 ? undefined : derived.get(id);

  return id !== undefined && isOwn(value) ? { id, value } : undefined;
}

/** Whether `mode` stands handles of its own on `item`, or on the one object without one: an
 * obstacle only in Resize, as Move and Rotate keep the gizmo. */
function owned(mode: Mode, item: ReturnType<typeof itemOf>): boolean {
  if (item === undefined) return STANDING[mode] !== undefined;

  return item.value.kind !== "obstacle" || mode === "resize";
}

/** The handles of `mode` on the item `id`. */
function itemHandles(mode: Mode, id: Id, value: Own): readonly Handle[] {
  if (value.kind === "opening") return openingHandles(mode, id, value);

  return value.kind === "balcony"
    ? balconyHandles(mode, id, value)
    : obstacleHandles(mode, id, value);
}

export class Grips {
  readonly #engine: Pick<Engine, "read">;
  readonly #picks: Picks;
  /** What the grip was read for. */
  #key = "";
  #grip: Grip | undefined;
  /** The handles standing on the model. */
  #following: Following | undefined;

  constructor(engine: Pick<Engine, "read">, picks: Picks) {
    this.#engine = engine;
    this.#picks = picks;
  }

  get last(): Grip | undefined {
    return this.#grip;
  }

  /** The grip of `mode` on `ids` once `answers` answers came, read again only once one of them
   * changed. */
  of(mode: Mode, ids: readonly Id[], answers: number): Grip | undefined {
    const key = `${mode}:${answers}:${ids.join(",")}`;

    if (key !== this.#key) {
      this.#key = key;
      this.#grip = this.#read(mode, ids);
    }

    return this.#grip;
  }

  /** A drag's preview answered: the handles standing on the model follow it. */
  fold(answer: Answer): void {
    if (this.#following === undefined || this.#grip === undefined) return;

    this.#following = this.#following.fold(answer);
    this.#grip = { ...this.#grip, fixed: this.#following.handles };
  }

  #read(mode: Mode, ids: readonly Id[]): Grip | undefined {
    const reading = ids.length === 0 ? undefined : this.#engine.read(ids);

    this.#following = undefined;

    if (reading === undefined || "refused" in reading) return undefined;

    const grip = gripOf(reading);
    const item = itemOf(reading, ids);

    if (grip === undefined || !owned(mode, item)) return grip;

    this.#following =
      item === undefined
        ? this.#stood(ids, STANDING[mode])
        : following(
            item.value,
            (on, { changed }) => itemOf(changed, [item.id])?.value ?? on,
            (on) => itemHandles(mode, item.id, on),
          );

    return this.#following && { ...grip, fixed: this.#following.handles };
  }

  /** `handles` on the one object `ids` name, read with its building; none for several. */
  #stood(
    ids: readonly Id[],
    handles: ((stood: Stood) => readonly Handle[]) | undefined,
  ): Following | undefined {
    const [id] = ids;
    const building = id === undefined ? undefined : this.#picks.known.buildingOf(id);

    if (id === undefined || ids.length > 1 || building === undefined) return undefined;

    const on = stoodOn(this.#engine, building, id);

    return on && handles && following(on, folded, handles);
  }
}
