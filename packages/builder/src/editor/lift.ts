// Holding a module (ADR 31 *Holding a module*, #958): a press held 300 ms on a module lifts it,
// and the drag that follows moves it, or the selection it is in, in its face's plane with the
// engine's snapping, as one undo step; a press that moves sooner is no lift. A second finger, or
// the press taken away, puts the drag back.
import type { Hit, Id, Operation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import { pickedBy } from "./filter.ts";
import { NOTHING, still, type Desk, type Pointed, type Shown } from "./mode.ts";

/** Milliseconds a press is held on a module before it lifts. */
const HOLD = 300;

type Place = readonly [number, number];

interface Lift {
  /** The pointer that pressed. */
  readonly id: number;
  readonly ids: readonly Id[];
  readonly since: number;
  /** Through where it pressed, and where that strikes, x and z: struck again once the drag
   * passes its modules by, on the roof under them. */
  readonly ray: Ray;
  readonly from: Place;
  readonly lifted: boolean;
  /** Its drag runs. */
  readonly moving: boolean;
}

/** What `ray` strikes: during the drag what it moves is passed by. */
function hitOf(ray: Ray, { reads }: Desk): Hit | undefined {
  const hit = reads.pick(ray);

  return hit === null || "refused" in hit ? undefined : hit;
}

/** Where `ray` strikes the scene, x and z. */
function struck(ray: Ray, desk: Desk): Place | undefined {
  const hit = hitOf(ray, desk);

  return hit && [hit.at[0], hit.at[2]];
}

const moveOf = (ids: readonly Id[], [x, z]: Place, [toX, toZ]: Place): Operation => ({
  op: "move",
  ids,
  offset: [toX - x, toZ - z],
});

export class Lifting {
  #lift: Lift | undefined;
  #shown: Shown = NOTHING;

  /** Its lift, or the press waiting for one. */
  get shown(): Shown {
    return this.#shown;
  }

  /** A left press: one on a module the filter picks may lift it. */
  pressed({ id, ray }: Pointed, desk: Desk): void {
    // Where no module is picked, a press asks the engine nothing.
    const hit = desk.filter.pickable.includes("module") ? hitOf(ray, desk) : undefined;
    const picked = hit && pickedBy(desk.filter, hit);

    if (hit === undefined || picked?.kind !== "module") {
      this.#drop();

      return;
    }

    this.#set({
      id,
      ids: desk.selection.includes(picked.id) ? desk.selection : [picked.id],
      since: desk.now(),
      ray,
      from: [hit.at[0], hit.at[2]],
      lifted: false,
      moving: false,
    });
  }

  /** Time passed: a press held long enough lifts its modules. */
  tick(desk: Desk): void {
    const lift = this.#lift;

    if (lift !== undefined && !lift.lifted && desk.now() - lift.since >= HOLD)
      this.#set({ ...lift, lifted: true });
  }

  /** A move of the press that left `from`, where it was pressed: answers whether the lift takes
   * it, a drag of its modules. One sooner than the hold is no lift. */
  moved({ id, ray, pixel }: Pointed, from: readonly [number, number], desk: Desk): boolean {
    const lift = this.#lift;

    if (lift?.id !== id) return false;

    if (!lift.moving && still(from, pixel)) return true;

    this.tick(desk);

    const now = this.#lift;

    if (now === undefined || !now.lifted) {
      this.#drop();

      return false;
    }

    let moving = now;

    if (!now.moving) {
      if (!desk.drag.begin(moveOf(now.ids, now.from, now.from))) {
        this.#drop();

        return true;
      }

      moving = { ...now, from: struck(now.ray, desk) ?? now.from, moving: true };
      this.#set(moving);
    }

    const to = struck(ray, desk);

    if (to !== undefined) desk.drag.preview(moveOf(moving.ids, moving.from, to));

    return true;
  }

  /** The press let go: answers whether it ended the lift's drag, one step. */
  released({ id }: Pointed, desk: Desk): boolean {
    const lift = this.#lift;

    if (lift?.id !== id) return false;

    this.#drop();

    if (lift.moving) desk.drag.commit();

    return lift.moving;
  }

  /** The press taken away, or a second finger: the drag is put back. */
  cancelled(desk: Desk): void {
    if (this.#lift?.moving === true) desk.drag.cancel();

    this.#drop();
  }

  #drop(): void {
    this.#lift = undefined;
    this.#shown = NOTHING;
  }

  #set(lift: Lift): void {
    this.#lift = lift;
    this.#shown = lift.lifted ? { lifted: lift.ids } : { waiting: true };
  }
}
