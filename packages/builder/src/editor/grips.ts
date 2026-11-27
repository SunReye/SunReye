// Where the mode's handles stand (ADR 31, #924, #925), read from the engine for the selection
// once after each answer. Move's and Rotate's gizmo stands over the selection; Resize's and Edit
// shape's handles stand on the one selected object, and follow a drag's previews, as the engine
// refuses reads while one runs.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id } from "@sunreye/scene";
import type { Mode } from "./filter.ts";
import { gripOf, type Grip, type Handle } from "./gizmo.ts";
import { outlineHandles } from "./outline.ts";
import type { Picks } from "./picks.ts";
import { sizers } from "./sizing.ts";
import { folded, stoodOn, type Stood } from "./stood.ts";

/** Edit shape, as a filter names it. */
const OUTLINING = "editShape" satisfies Mode;

/** The modes whose handles stand on the one selected object, and what makes them. */
const STANDING: Partial<Record<Mode, (stood: Stood) => readonly Handle[]>> = {
  resize: sizers,
  [OUTLINING]: outlineHandles,
};

export class Grips {
  readonly #engine: Pick<Engine, "read">;
  readonly #picks: Picks;
  /** What the grip was read for. */
  #key = "";
  #grip: Grip | undefined;
  /** What the handles stand on, and what makes them of it. */
  #stood: { readonly on: Stood; readonly handles: (stood: Stood) => readonly Handle[] } | undefined;

  constructor(engine: Pick<Engine, "read">, picks: Picks) {
    this.#engine = engine;
    this.#picks = picks;
  }

  /** The grip last read. */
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

  /** A drag's preview answered: the handles standing on the object follow it. */
  fold(answer: Answer): void {
    if (this.#stood === undefined || this.#grip === undefined) return;

    const on = folded(this.#stood.on, answer);

    this.#stood = { ...this.#stood, on };
    this.#grip = { ...this.#grip, fixed: this.#stood.handles(on) };
  }

  #read(mode: Mode, ids: readonly Id[]): Grip | undefined {
    const reading = ids.length === 0 ? undefined : this.#engine.read(ids);
    const grip = reading === undefined || "refused" in reading ? undefined : gripOf(reading);
    const handles = STANDING[mode];

    this.#stood = undefined;

    if (handles === undefined || grip === undefined) return grip;

    const on = this.#stand(ids);

    if (on === undefined) return undefined;

    this.#stood = { on, handles };

    return { ...grip, fixed: handles(on) };
  }

  /** The reading of the one object `ids` name, with its building; none for several. */
  #stand(ids: readonly Id[]): Stood | undefined {
    const [id] = ids;

    if (id === undefined || ids.length > 1) return undefined;

    const building = this.#picks.buildingOf(id);

    return building === undefined ? undefined : stoodOn(this.#engine, building, id);
  }
}
