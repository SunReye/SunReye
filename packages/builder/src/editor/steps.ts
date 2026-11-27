// The controller's steps (ADR 31, #924, #925): an operation run as one undo step, undo and redo,
// Delete and Duplicate. Every step's answer is told to picking, so the selection keeps only what
// still exists, and a step taken is one more unsaved. It holds the controller's one drag.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Operation, Refused } from "@sunreye/scene";
import { copiesOf } from "./copies.ts";
import { Drag, type Reached } from "./drag.ts";
import type { Mode } from "./filter.ts";
import type { Grip } from "./gizmo.ts";
import { GRIPPED } from "./tools.ts";
import { wholesOf } from "./wholes.ts";

/** The actions that are one step each. */
const STEPS = ["undo", "redo", "delete", "duplicate"] as const;

export type Step = (typeof STEPS)[number];

/** What a mode may read of the engine. */
export type Reads = Pick<Readonly<Engine>, "pick" | "nearby" | "read">;

export const isStep = (action: string): action is Step => STEPS.some((step) => step === action);

export class Steps {
  readonly drag: Drag;
  readonly #reached: Reached;
  readonly #taken: (deleted: readonly Id[]) => void;

  /** `taken` is told what each step deleted, once picking has its answer. */
  constructor(reached: Reached, taken: (deleted: readonly Id[]) => void) {
    this.#reached = reached;
    this.#taken = taken;
    this.drag = new Drag(reached);
  }

  /** Runs `operation` as one undo step; refused, nothing changed. */
  edit(operation: Operation): boolean {
    return this.answer(operation) !== undefined;
  }

  /** Runs `operation` as one undo step and answers what it changed; refused, nothing. */
  answer(operation: Operation): Answer | undefined {
    const result = this.#reached.engine.apply(operation);

    return this.#stepped(result) ? result : undefined;
  }

  /** The engine's reads: they edit nothing. */
  get reads(): Reads {
    return this.#reached.engine;
  }

  /** Where the handles of `mode` stand for the selection; none for a mode without them. */
  gripOf(mode: Mode): Grip | undefined {
    const { picks } = this.#reached;

    return GRIPPED.includes(mode)
      ? this.drag.gripOf(mode, picks.selected, picks.answers)
      : undefined;
  }

  /** Takes the step `action` names; answers whether it was taken. */
  take(action: Step): boolean {
    const { engine, picks } = this.#reached;

    if (action === "delete") return this.edit({ op: "delete", ids: picks.selected });

    return action === "duplicate" ? this.#duplicate() : this.#stepped(engine[action]());
  }

  /** Copies the selection beside it, a part with its building unless it is a dormer (ADR 31 *Duplicate*) and selects the copies. */
  #duplicate(): boolean {
    const { engine, picks } = this.#reached;
    const originals = wholesOf(engine, picks.picked, (id) => picks.buildingOf(id));
    const result = engine.apply({ op: "duplicate", ids: originals.map(({ id }) => id) });

    if (!this.#stepped(result)) return false;

    picks.take(copiesOf(engine, originals, result));

    return true;
  }

  /** What a step answered, told to picking; a step taken is one more unsaved. */
  #stepped(result: Answer | Refused): result is Answer {
    if (!this.#reached.picks.answered(result)) return false;

    this.#taken(result.deleted);
    this.#reached.session.edited();

    return true;
  }
}
