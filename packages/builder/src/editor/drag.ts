// The controller's drag (ADR 31 *A drag*, #924): begin, preview, commit and cancel on the engine,
// one at a time. While it runs the engine refuses every other call, so the controller refuses
// Save, undo, redo and a mode change itself, and nothing is read: the gizmo stays where it was
// read before the drag, moved only by the drag's own values.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays, and picking is changed in place. */
import type { Answer, Engine, Operation, Refused } from "@sunreye/scene";
import type { Mode } from "./filter.ts";
import type { Grip } from "./gizmo.ts";
import { Grips } from "./grips.ts";
import type { Picks } from "./picks.ts";
import type { Session } from "./session.ts";

/** The drag as a mode holds it: begun, shown again, then committed or cancelled. */
export interface Dragging {
  /** Begins a drag of `operation`. Refused, no drag begins and it answers false. */
  readonly begin: (operation: Operation) => boolean;
  /** Shows the drag with new arguments. Refused, the last valid one stays and it answers false. */
  readonly preview: (operation: Operation) => boolean;
  /** Ends the drag as one undo step: the last valid preview. */
  readonly commit: () => void;
  /** Ends the drag with the scene as before it. */
  readonly cancel: () => void;
  /** Takes the last step back and runs `operation` in its place, one undo step, answering what it
   * changed. Refused, the last step stands and it answers nothing. */
  readonly amend: (operation: Operation) => Answer | undefined;
}

export class Drag implements Dragging {
  readonly #engine: Readonly<Engine>;
  readonly #picks: Picks;
  readonly #session: Pick<Session, "edited">;
  readonly #grips: Grips;
  #running = false;

  constructor(engine: Readonly<Engine>, picks: Picks, session: Pick<Session, "edited">) {
    this.#engine = engine;
    this.#picks = picks;
    this.#session = session;
    this.#grips = new Grips(engine, picks);
  }

  get running(): boolean {
    return this.#running;
  }

  /** Where the handles of `mode` stand for the selection, where the mode has them: read again
   * only once the selection or the mode changed or an answer came; while a drag runs, as its
   * previews leave them. */
  gripOf(mode: Mode, gripped: boolean): Grip | undefined {
    const { selected, answers } = this.#picks;

    if (!gripped) return undefined;

    return this.#running ? this.#grips.last : this.#grips.of(mode, selected, answers);
  }

  begin(operation: Operation): boolean {
    const engine = this.#engine;
    const picks = this.#picks;
    const result = engine.begin(operation);

    this.#running = this.#shown(result);

    if (!this.#running) picks.ended(result, false);

    return this.#running;
  }

  preview(operation: Operation): boolean {
    return this.#shown(this.#engine.preview(operation));
  }

  /** A begin's or a preview's answer, told to picking and to the handles standing on the
   * object; answers whether the engine took it. */
  #shown(result: Answer | Refused): boolean {
    if (!this.#picks.previewed(result)) return false;

    this.#grips.fold(result);

    return true;
  }

  /** The last valid preview as one step: a refusal before it stays shown. */
  commit(): void {
    this.#end(false);
  }

  cancel(): void {
    this.#end(true);
  }

  /** Takes the last step back and runs `operation` in its place, answering what it changed.
   * Refused, the step taken back is made again and the refusal shows. */
  amend(operation: Operation): Answer | undefined {
    const engine = this.#engine;
    const picks = this.#picks;

    if (!this.#stepped(engine.undo())) return undefined;

    const result = engine.apply(operation);

    if (this.#stepped(result)) return result;

    this.#stepped(engine.redo());
    picks.answered(result);

    return undefined;
  }

  /** A step's answer, told to picking; taken, one more unsaved. */
  #stepped(result: Answer | Refused): result is Answer {
    const taken = this.#picks.answered(result);

    if (taken) this.#session.edited();

    return taken;
  }

  #end(cancelled: boolean): void {
    const engine = this.#engine;
    const picks = this.#picks;
    const session = this.#session;

    if (!this.#running) return;

    this.#running = false;

    if (cancelled) picks.ended(engine.cancel(), true);
    else {
      picks.ended(engine.commit(), false);
      session.edited();
    }
  }
}
