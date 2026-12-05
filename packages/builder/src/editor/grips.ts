// Where the mode's handles stand (ADR 31, #924, #925), read from the engine for the selection
// once after each answer. Move's and Rotate's gizmo stands over the selection; Resize's and Edit
// shape's handles stand on the one selected object, and follow a drag's previews, as the engine
// refuses reads while one runs. A selected opening or balcony has handles of its own in every
// mode, a roof chimney or what stands on the ground in Resize; a fence in Edit shape has its
// points as a drawing's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Reading } from "@sunreye/scene";
import { EDIT_POINTS, isOnGround, type Mode } from "./filter.ts";
import { gripOf, type Grip, type Handle } from "./gizmo.ts";
import { editHandles } from "./edit-shape-handles.ts";
import { fieldHandles } from "./field-handles.ts";
import { itemHandles, itemOf } from "./item-handles.ts";
import { isRoofKind, unedited } from "./roof-kinds.ts";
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

/** Whether `mode` stands handles of its own on `item`, or on the one object without one: a
 * chimney, a window or what stands on the ground only in Resize, as Move and Rotate keep the
 * gizmo. */
function owned(mode: Mode, item: ReturnType<typeof itemOf>): boolean {
  if (item === undefined) return STANDING[mode] !== undefined;

  const { kind } = item.value;

  return (!isOnGround(kind) && !isRoofKind(kind)) || mode === "resize";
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
    const spread = this.#spread(ids);
    const reading = ids.length === 0 ? undefined : this.#engine.read(spread);

    this.#following = undefined;

    if (reading === undefined || "refused" in reading) return undefined;

    // A roof kind that is neither moved, turned nor sized, as existing PV: nothing stands over it.
    if (ids.some((id) => unedited(reading.derived.get(id)?.kind))) return undefined;

    const grip = gripOf(reading, spread);

    return grip && this.#fixed(mode, ids, reading, grip);
  }

  /** `grip` with the handles of `mode` that stand on the model, where it has them. */
  #fixed(mode: Mode, ids: readonly Id[], reading: Reading, grip: Grip): Grip | undefined {
    const fields = fieldHandles(mode, ids, reading);

    if (fields !== undefined) {
      this.#following = following(
        fields,
        (on) => on,
        (on) => on,
      );

      return { ...grip, fixed: fields };
    }

    const item = itemOf(reading, ids, mode);

    if (!owned(mode, item)) return grip;

    this.#following =
      item === undefined
        ? this.#stood(ids, STANDING[mode])
        : following(
            item.value,
            (on, { changed }) => itemOf(changed, [item.id], mode)?.value ?? on,
            (on) => itemHandles(mode, item.id, on),
          );

    return this.#following && { ...grip, fixed: this.#following.handles };
  }

  /** `ids` with the modules of the fields among them: a field is drawn and sized by them. */
  #spread(ids: readonly Id[]): readonly Id[] {
    const modules = this.#picks.known.elements.flatMap(({ id, field }) =>
      field !== undefined && ids.includes(field) ? [id] : [],
    );

    return modules.length === 0 ? ids : [...ids, ...modules];
  }

  /** `handles` on the one object `ids` name, read with its building; none for several. */
  #stood(
    ids: readonly Id[],
    handles: ((stood: Stood) => readonly Handle[]) | undefined,
  ): Following | undefined {
    const [id] = ids;
    const building = id === undefined ? undefined : this.#picks.known.buildingOf(id);

    if (id === undefined || ids.length > 1 || building === undefined) return undefined;

    const on = stoodOn(this.#engine, building, id, this.#picks.known.onFace);

    return on && handles && following(on, folded, handles);
  }
}
