// The controller's steps (ADR 31, #924, #925): an operation run as one undo step, undo and redo,
// Delete and Duplicate. Every step's answer is told to picking, so the selection keeps only what
// still exists, and a step taken is one more unsaved.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Operation, Refused } from "@sunreye/scene";
import { copiesOf } from "./copies.ts";
import { wholesOf } from "./wholes.ts";
import type { Step } from "./keys.ts";
import type { Picked } from "./filter.ts";
import type { Picks } from "./picks.ts";
import type { Session } from "./session.ts";

export class Steps {
  readonly #engine: Readonly<Engine>;
  readonly #picks: Picks;
  readonly #session: Pick<Session, "edited">;
  readonly #taken: (deleted: readonly Id[]) => void;
  /** What Copy held, as Duplicate would send it. */
  #copied: readonly Picked[] = [];

  /** `taken` is told what each step deleted, once picking has its answer. */
  constructor(
    engine: Readonly<Engine>,
    picks: Picks,
    session: Pick<Session, "edited">,
    taken: (deleted: readonly Id[]) => void,
  ) {
    this.#engine = engine;
    this.#picks = picks;
    this.#session = session;
    this.#taken = taken;
  }

  /** Runs `operation` as one undo step; refused, nothing changed. */
  edit(operation: Operation): boolean {
    return this.answer(operation) !== undefined;
  }

  /** Runs `operation` as one undo step and answers what it changed; refused, nothing. */
  answer(operation: Operation): Answer | undefined {
    const result = this.#engine.apply(operation);

    return this.stepped(result) ? result : undefined;
  }

  /** What Copy holds that is still there. */
  get copied(): readonly Picked[] {
    return this.#copied;
  }

  /** Takes the step `action` names; answers whether it was taken. */
  take(action: Step): boolean {
    const engine = this.#engine;
    const picks = this.#picks;

    if (action === "delete") return this.edit({ op: "delete", ids: picks.selected });

    if (action === "copy") {
      this.#copied = wholesOf(picks.picked, picks.known);

      return true;
    }

    if (action === "paste") return this.#duplicate(this.#copied);

    return action === "duplicate"
      ? this.#duplicate(wholesOf(picks.picked, picks.known))
      : this.stepped(engine[action]());
  }

  /** Copies `originals` beside them, a part with its building unless it is a dormer (ADR 31
   * *Duplicate*), and selects the copies. */
  #duplicate(originals: readonly Picked[]): boolean {
    const engine = this.#engine;
    const picks = this.#picks;
    const result = engine.apply({ op: "duplicate", ids: originals.map(({ id }) => id) });

    if (!this.stepped(result)) return false;

    picks.take(copiesOf(engine, originals, result));

    return true;
  }

  /** What a step answered, told to picking; a step taken is one more unsaved. */
  stepped(result: Answer | Refused): result is Answer {
    if (!this.#picks.answered(result)) return false;

    this.#copied = this.#copied.filter(({ id }) => !result.deleted.includes(id));
    this.#taken(result.deleted);
    this.#session.edited();

    return true;
  }
}
