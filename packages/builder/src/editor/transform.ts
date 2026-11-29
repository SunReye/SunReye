// Move and Rotate (ADR 31, #924): a press on one of the gizmo's handles drags it as one engine
// transaction, begin, a preview per pointer move and commit on release; a press anywhere else
// selects and navigates as Select does. The value box shows the drag's values and takes typed ones.
import type { Pixel } from "./camera.ts";
import type { Caught, Gesture } from "./gesture.ts";
import { gestureOf } from "./gestures.ts";
import { handleAt } from "./reach.ts";
import { select } from "./select.ts";
import { NOTHING, type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";

interface Drag {
  readonly id: number;
  readonly gesture: Gesture;
  readonly from: Pixel;
  /** The last values the engine took. */
  readonly values: readonly number[];
  /** A preview was asked for: the release commits. */
  readonly previewed: boolean;
}

/** The value box: its gesture, its values, and whether a step stands for them. */
interface Box {
  readonly gesture: Gesture;
  readonly values: readonly number[];
  readonly at: Pixel;
  readonly stepped: boolean;
}

/** The offset a drag's values move by, for the gizmo to follow; none for a turn. */
function offsetOf({ gesture, values }: Drag): readonly [number, number] | undefined {
  const operation = gesture.operation(values);

  return operation.op === "move" ? operation.offset : undefined;
}

/** What shows of `box`: its values beside the pointer. */
const valuesOf = ({ at, gesture, values }: Box): NonNullable<Shown["values"]> => ({
  at,
  fields: gesture.names.map((name, field) => ({ name, value: values[field] ?? 0 })),
});

/** The values a drag reached, snapped unless `off`, the snap that caught and the operation they
 * ask: a snap's own where it has one, as exact as it found. */
function stepOf(
  gesture: Gesture,
  reached: readonly number[],
  off: boolean,
  desk: Desk,
): Required<Pick<Caught, "values" | "operation">> & Pick<Caught, "name"> {
  const caught = gesture.snap?.(reached, { off, desk });
  const values = caught?.values ?? reached;

  return {
    values,
    operation: caught?.operation ?? gesture.operation(values),
    ...(caught?.name && { name: caught.name }),
  };
}

class Transform implements ChosenMode {
  readonly #selecting = select();
  #drag: Drag | undefined;
  #box: Box | undefined;
  /** The snap that caught the drag's last move. */
  #snap: Shown["snap"];
  #shown: Shown = NOTHING;
  #made: readonly unknown[] = [];

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    if (this.#drag !== undefined) this.#dragging(this.#drag, input, desk);
    else if (!this.#pressed(input, desk)) {
      // A press elsewhere is no longer about the values shown.
      if (input.phase === "down") this.#box = undefined;

      this.#selecting.pointer(input, desk);
    }

    this.#refresh();
  }

  /** Esc backs out the drag, then the value box, then what Select holds. */
  escape(desk: Desk): boolean {
    let taken = true;

    if (this.#drag !== undefined) this.#cancelled(desk);
    else if (this.#box === undefined) taken = this.#selecting.escape(desk);
    else this.#box = undefined;

    this.#refresh();

    return taken;
  }

  /** Values typed into every field: during a drag they end the drag there; after one they take
   * that step's place; without one they are a step of their own. One undo step each way. */
  type(values: readonly number[], desk: Desk): void {
    const box = this.#box;

    if (box === undefined || values.length !== box.values.length) return;

    const operation = box.gesture.operation(values);

    if (this.#drag === undefined) {
      if (!(box.stepped ? desk.drag.amend(operation) !== undefined : desk.steps.edit(operation)))
        return;
    } else {
      if (!desk.drag.preview(operation)) return;

      desk.drag.commit();
      this.#drag = undefined;
    }

    this.#box = { ...box, values, stepped: true };
    this.#refresh();
  }

  forget(): void {
    this.#box = undefined;
    this.#refresh();
  }

  /** A left press on a handle begins its drag, unless the engine refuses it. Answers whether the
   * press was on a handle. */
  #pressed({ phase, button, id, ray, pixel }: Pointed, desk: Desk): boolean {
    if (phase !== "down" || button !== 0) return false;

    const handle = handleAt(desk.handles, desk.camera, desk.canvas, pixel);

    if (handle === undefined || desk.grip === undefined) return false;

    const gesture = gestureOf(handle, ray, desk.selection, desk.grip);

    if (gesture !== undefined && desk.drag.begin(gesture.operation(gesture.start))) {
      this.#drag = { id, gesture, from: pixel, values: gesture.start, previewed: false };
      this.#box = { gesture, values: this.#drag.values, at: pixel, stepped: false };
    }

    return true;
  }

  #dragging(drag: Drag, input: Pointed, desk: Desk): void {
    // A second finger puts the drag back.
    if (input.id !== drag.id) {
      if (input.phase === "down") this.#cancelled(desk);
    } else if (input.phase === "move") this.#moved(drag, input, desk);
    else if (input.phase === "up") this.#released(drag, desk);
    else if (input.phase === "cancel") this.#cancelled(desk);
  }

  #moved(drag: Drag, { ray, pixel, modifiers }: Pointed, desk: Desk): void {
    const reached = drag.gesture.at(ray);

    if (reached === undefined) return;

    const { values, name, operation } = stepOf(drag.gesture, reached, modifiers.alt, desk);

    this.#snap = name && { at: pixel, name };

    const taken = desk.drag.preview(operation);
    const now = { ...drag, previewed: true, ...(taken && { values }) };

    this.#drag = now;
    this.#box = { gesture: drag.gesture, values: now.values, at: pixel, stepped: false };
  }

  /** The drag let go: the last values the engine took are one step. A press that never moved is
   * none, and leaves the value box to type into. */
  #released({ gesture, values, previewed, from }: Drag, desk: Desk): void {
    if (previewed) desk.drag.commit();
    else desk.drag.cancel();

    this.#drag = undefined;
    this.#snap = undefined;
    this.#box = { gesture, values, at: this.#box?.at ?? from, stepped: previewed };
  }

  #cancelled(desk: Desk): void {
    desk.drag.cancel();
    this.#drag = undefined;
    this.#snap = undefined;
    this.#box = undefined;
  }

  /** What shows: Select's box, the value box, and the offset the gizmo follows during a drag;
   * another object only once one of them changed. */
  #refresh(): void {
    const from = [this.#selecting.shown, this.#box, this.#drag?.values, this.#snap];

    if (from.every((part, at) => part === this.#made[at])) return;

    this.#made = from;

    const offset = this.#drag && offsetOf(this.#drag);

    this.#shown = {
      ...this.#selecting.shown,
      ...(this.#box !== undefined && { values: valuesOf(this.#box) }),
      ...(offset !== undefined && { offset }),
      ...(this.#snap !== undefined && { snap: this.#snap }),
    };
  }
}

export const transform = (): ChosenMode => new Transform();
