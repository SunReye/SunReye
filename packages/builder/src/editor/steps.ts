// The controller's steps (ADR 31, #924): an operation run as one undo step, undo and redo, and
// Delete. Every step's answer is told to picking, so the selection keeps only what still exists,
// and a step taken is one more unsaved. It holds the controller's one drag.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Operation, Refused } from "@sunreye/scene";
import { Drag, type Reached } from "./drag.ts";

export class Steps {
  readonly drag: Drag;
  readonly #reached: Reached;

  constructor(reached: Reached) {
    this.#reached = reached;
    this.drag = new Drag(reached);
  }

  /** Runs `operation` as one undo step; refused, nothing changed. */
  edit(operation: Operation): boolean {
    return this.#stepped(this.#reached.engine.apply(operation));
  }

  /** A step back or forth through the history. */
  history(action: "undo" | "redo"): void {
    this.#stepped(this.#reached.engine[action]());
  }

  /** Takes the selection out. */
  delete(): void {
    this.edit({ op: "delete", ids: this.#reached.picks.selected });
  }

  /** What a step answered, told to picking; a step taken is one more unsaved. */
  #stepped(result: Answer | Refused): result is Answer {
    if (!this.#reached.picks.answered(result)) return false;

    this.#reached.session.edited();

    return true;
  }
}
