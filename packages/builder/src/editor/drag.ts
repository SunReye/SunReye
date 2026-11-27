// The controller's drag (ADR 31 *A drag*, #924): begin, preview, commit and cancel on the engine,
// one at a time. While it runs the engine refuses every other call, so the controller refuses
// Save, undo, redo and a mode change itself, and nothing is read: the gizmo stays where it was
// read before the drag, moved only by the drag's own values.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays, and picking is changed in place. */
import type { Answer, Engine, Operation, Refused } from "@sunreye/scene";
import { gripOf, type Grip } from "./gizmo.ts";
import type { Picks } from "./picks.ts";
import type { Session } from "./session.ts";

/** What a drag reaches of its editor. */
export interface Reached {
  readonly engine: Readonly<Engine>;
  readonly picks: Picks;
  readonly session: Pick<Session, "edited">;
}

export class Drag {
  readonly #reached: Reached;
  #running = false;
  /** What the grip was read for, and the grip. */
  #gripped = "";
  #grip: Grip | undefined;

  constructor(reached: Reached) {
    this.#reached = reached;
  }

  get running(): boolean {
    return this.#running;
  }

  /** Where the gizmo stands for the selection, where the mode has one: read again only once the
   * selection changed or an answer came; the last one while a drag runs. */
  gripOf(gripped: boolean): Grip | undefined {
    const { selected: ids, answers } = this.#reached.picks;

    if (!gripped) return undefined;

    const key = `${answers}:${ids.join(",")}`;

    if (this.#running || key === this.#gripped) return this.#grip;

    this.#gripped = key;

    const reading = ids.length === 0 ? undefined : this.#reached.engine.read(ids);

    this.#grip = reading === undefined || "refused" in reading ? undefined : gripOf(reading);

    return this.#grip;
  }

  begin(operation: Operation): boolean {
    const { engine, picks } = this.#reached;

    picks.prepare();

    const result = engine.begin(operation);

    this.#running = picks.previewed(result);

    if (!this.#running) picks.ended(result, false);

    return this.#running;
  }

  preview(operation: Operation): boolean {
    return this.#reached.picks.previewed(this.#reached.engine.preview(operation));
  }

  /** The last valid preview as one step: a refusal before it stays shown. */
  commit(): void {
    this.#end(false);
  }

  cancel(): void {
    this.#end(true);
  }

  /** Takes the last step back and runs `operation` in its place. Refused, the step taken back is
   * made again and the refusal shows. */
  amend(operation: Operation): boolean {
    const { engine, picks } = this.#reached;

    if (!this.#stepped(engine.undo())) return false;

    const result = engine.apply(operation);

    if (this.#stepped(result)) return true;

    this.#stepped(engine.redo());
    picks.answered(result);

    return false;
  }

  /** A step's answer, told to picking; taken, one more unsaved. */
  #stepped(result: Answer | Refused): boolean {
    const taken = this.#reached.picks.answered(result);

    if (taken) this.#reached.session.edited();

    return taken;
  }

  #end(cancelled: boolean): void {
    const { engine, picks, session } = this.#reached;

    if (!this.#running) return;

    this.#running = false;

    if (cancelled) picks.ended(engine.cancel(), true);
    else {
      picks.ended(engine.commit(), false);
      session.edited();
    }
  }
}
