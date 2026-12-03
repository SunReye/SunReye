// The controller's steps (ADR 31, #924, #925): an operation run as one undo step, undo and redo,
// Delete and Duplicate. Every step's answer is told to picking, so the selection keeps only what
// still exists, and a step taken is one more unsaved.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Code, Engine, Id, Notice, Operation, Refused } from "@sunreye/scene";
import { copiesOf } from "./copies.ts";
import { fieldsOn } from "./face-modules.ts";
import { clears } from "./menu.ts";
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
    const result = this.attempt(operation);

    return result !== undefined && "code" in result ? undefined : result;
  }

  /** As `answer`, but a refusal coded `asks` comes back untold: the mode asks the user. */
  attempt(operation: Operation, asks?: Code): Answer | Notice | undefined {
    const result = this.#engine.apply(operation);

    if ("refused" in result && result.refused.code === asks) return result.refused;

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

    if (action === "delete") {
      const ids = this.#deleted();

      // A face cleared that holds no modules: nothing to do.
      return ids.length > 0 && this.edit({ op: "delete", ids });
    }

    if (action === "copy") {
      this.#copied = wholesOf(picks.picked, picks.known);

      return true;
    }

    if (action === "paste") return this.#duplicate(this.#copied);

    return action === "duplicate"
      ? this.#duplicate(wholesOf(picks.picked, picks.known))
      : this.stepped(engine[action]());
  }

  /** What Delete takes: the selection, a roof face's fields in its place where the filter clears
   * a face's modules (ADR 31). */
  #deleted(): readonly Id[] {
    const picks = this.#picks;

    if (!clears(picks.filter.pickable)) return picks.selected;

    return picks.picked.flatMap(({ id, kind }) =>
      kind === "face" ? fieldsOn(this.#engine, id) : [id],
    );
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
