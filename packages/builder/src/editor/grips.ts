// Where the mode's handles stand (ADR 31, #924, #925), read from the engine for the selection
// once after each answer. Move's and Rotate's gizmo stands over the selection; Resize's and Edit
// shape's handles stand on the one selected object, and follow a drag's previews, as the engine
// refuses reads while one runs. A selected opening has handles of its own in every mode.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Reading } from "@sunreye/scene";
import { EDIT_POINTS, type Mode } from "./filter.ts";
import { gripOf, type Grip, type Handle } from "./gizmo.ts";
import { editHandles } from "./edit-shape-handles.ts";
import { chimneyHandles, chimneyOf, type Chimney } from "./chimney-handles.ts";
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

/** The one opening `ids` name, as `reading` reads it; none for anything else. */
function openingOf(
  { derived }: Reading,
  ids: readonly Id[],
): { readonly id: Id; readonly value: Opening } | undefined {
  const [id] = ids;
  const value = id === undefined || ids.length > 1 ? undefined : derived.get(id);

  return id !== undefined && value?.kind === "opening" ? { id, value } : undefined;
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

    return grip && this.#on(grip, mode, reading, ids);
  }

  /** `grip` with the handles of `mode` that stand on the one object `ids` name, as `reading`
   * reads it, where it has any. */
  #on(grip: Grip, mode: Mode, reading: Reading, ids: readonly Id[]): Grip | undefined {
    const chimney = chimneyOf(reading, ids);

    if (chimney !== undefined) return this.#lying(grip, mode, chimney);

    const opening = openingOf(reading, ids);

    if (opening === undefined && STANDING[mode] === undefined) return grip;

    this.#following =
      opening === undefined
        ? this.#stood(ids, STANDING[mode])
        : following(
            opening.value,
            (on, { changed }) => openingOf(changed, [opening.id])?.value ?? on,
            (on) => openingHandles(mode, opening.id, on),
          );

    return this.#following && { ...grip, fixed: this.#following.handles };
  }

  /** The grip on a chimney: Move's arrows and Rotate's ring, as on any selection, and in Resize
   * its own handles, following its previews. */
  #lying(grip: Grip, mode: Mode, { id, value }: { id: Id; value: Chimney }): Grip {
    if (mode !== "resize") return grip;

    this.#following = following(
      value,
      (on, { changed }) => chimneyOf(changed, [id])?.value ?? on,
      (on) => chimneyHandles(mode, id, on),
    );

    return { ...grip, fixed: this.#following.handles };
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
