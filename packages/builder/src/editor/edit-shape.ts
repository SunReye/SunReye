// Edit shape (ADR 31, #925): the selected object's points and edges are handles. A drag on one
// moves it as Move's handles are dragged; a press on one picks it, and the mode's menu and
// Delete act on what is picked: a point inserted where an edge was pressed, a point or an edge
// taken out. A press anywhere else selects and navigates as Select does.
import type { Operation } from "@sunreye/scene";
import type { EditHandle } from "./gizmo.ts";
import type { Item } from "./menu.ts";
import { along } from "./rays.ts";
import { handleAt } from "./reach.ts";
import { NOTHING, type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";
import { transform } from "./transform.ts";

/** The point or edge picked, and for an edge how far from its start it was pressed, metres. */
interface Picked {
  readonly handle: EditHandle;
  readonly spot: number;
}

/** How far from its start the edge `handle` is pressed: its middle where the ray runs along it. */
function spotOn({ from, to }: Extract<EditHandle, { handle: "line" }>, { ray }: Pointed): number {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const axis = [(to[0] - from[0]) / length, 0, (to[2] - from[2]) / length] as const;

  return along(ray, from, axis) ?? length / 2;
}

/** The point or edge a press is on; none off every handle. */
function pickedAt(input: Pointed, { handles, camera, canvas }: Desk): Picked | undefined {
  const handle = handleAt(handles, camera, canvas, input.pixel);

  if (handle?.handle === "point") return { handle, spot: 0 };

  return handle?.handle === "line" ? { handle, spot: spotOn(handle, input) } : undefined;
}

/** What `action` asks of the engine for what is picked; none where it asks nothing of it. */
function asked(action: string, { handle, spot }: Picked): Operation | undefined {
  if (action === "insertPoint" && handle.handle === "line")
    return { op: "insertPoint", edge: handle.id, offset: spot };

  if (action !== "delete") return undefined;

  return handle.handle === "point"
    ? { op: "deletePoint", point: handle.id }
    : { op: "delete", ids: [handle.id] };
}

const ON_EDGE: readonly Item[] = [{ action: "insertPoint" }, { action: "delete" }];
const ON_POINT: readonly Item[] = [{ action: "delete" }];

class EditPoints implements ChosenMode {
  readonly #moving = transform();
  #picked: Picked | undefined;
  #shown: Shown = NOTHING;
  #made: readonly unknown[] = [];

  /** What the drags show, and what is picked; another object only once either changed. */
  get shown(): Shown {
    const from = [this.#moving.shown, this.#picked];

    if (from.some((part, at) => part !== this.#made[at])) {
      this.#made = from;
      this.#shown = {
        ...this.#moving.shown,
        ...(this.#picked !== undefined && { picked: this.#picked.handle.id }),
      };
    }

    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    // A left press picks the handle it is on, and off every handle none.
    if (input.phase === "down" && input.button === 0) this.#picked = pickedAt(input, desk);

    this.#moving.pointer(input, desk);
  }

  /** A right click on a point or an edge picks it and offers what is done to it. */
  context(input: Pointed, desk: Desk): readonly Item[] | undefined {
    this.#picked = pickedAt(input, desk);
    this.#moving.forget?.();

    if (this.#picked === undefined) return undefined;

    return this.#picked.handle.handle === "line" ? ON_EDGE : ON_POINT;
  }

  /** Insert point and Delete act on what is picked; with nothing picked they are not the
   * mode's. */
  act(action: string, desk: Desk): boolean {
    const operation = this.#picked && asked(action, this.#picked);

    if (operation === undefined) return false;

    desk.steps.edit(operation);
    // The step taken is no longer about what was picked.
    this.forget();

    return true;
  }

  /** Esc backs out the drag and the value box, then what is picked. */
  escape(desk: Desk): boolean {
    if (this.#moving.escape(desk)) return true;

    const picked = this.#picked !== undefined;

    this.#picked = undefined;

    return picked;
  }

  type(values: readonly number[], desk: Desk): void {
    this.#moving.type?.(values, desk);
  }

  forget(): void {
    this.#picked = undefined;
    this.#moving.forget?.();
  }
}

export const editPoints = (): ChosenMode => new EditPoints();
