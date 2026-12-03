// Lay row (ADR 31, #957): Module's mode for laying modules on the roof face or railing side
// selected. A press on it begins a drag of a row from there, each move shows the row to where the
// pointer is on it, and the release lays it as one undo step; a tap lays one module. A refused
// preview keeps the last valid row. Without one selected a press on a roof face, or a module on
// one, selects the face in its roof view; elsewhere it selects what it strikes, as Select's does.
// Before a press a mouse or pen over it shows the ghost, read from `landing`
// (#966). A railing side has no roof view: the row hangs on it where the pointer strikes it or
// a module of it, and the engine takes the way along it.
import type { Hit, Id, Operation, Orientation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import type { CarrierTarget } from "./carriers.ts";
import { faceUnder } from "./roof.ts";
import { NOTHING, type ChosenMode, type Desk, type Pointed, type Shown } from "./mode.ts";

type Place = readonly [number, number];

/** The roof face or railing side selected, alone; none otherwise. */
function targetOf({ selection, reads, railing }: Desk): CarrierTarget | undefined {
  if (railing !== undefined) return { on: railing.balcony, side: railing.side };

  const [face, ...more] = selection;

  if (face === undefined || more.length > 0) return undefined;

  const reading = reads.read([face]);

  return "refused" in reading || reading.derived.get(face)?.kind !== "face"
    ? undefined
    : { on: face };
}

/** Whether `hit` is on the railing `target`: its balcony, or a module of a field on it. */
function onRailing(hit: Hit, { on, side }: CarrierTarget, { reads }: Desk): boolean {
  if (hit.kind === "balcony") return hit.id === on;

  if (hit.kind !== "module" || hit.field === undefined) return false;

  const reading = reads.read([hit.field]);
  const field = "refused" in reading ? undefined : reading.derived.get(hit.field);

  return (
    field?.kind === "moduleField" &&
    field.carrier.kind === "balconyRailing" &&
    field.carrier.balcony === on &&
    field.carrier.side === side
  );
}

/** What `ray` strikes first; none where it strikes nothing. */
function hitOf(ray: Ray, { reads }: Desk): Hit | undefined {
  const hit = reads.pick(ray);

  return hit === null || "refused" in hit ? undefined : hit;
}

/** The roof face or railing side `hit` lies on as `target` reads it: a railing side takes its
 * own balcony and the modules of its field, a roof face whatever lies on any face. */
function carrierUnder(hit: Hit, target: CarrierTarget, desk: Desk): Id | undefined {
  if (target.side === undefined) return faceUnder(desk.reads, hit.id);

  return onRailing(hit, target, desk) ? target.on : undefined;
}

/** Whether `hit` is off the railing side `target`; a roof face takes any hit. */
const strays = (hit: Hit, target: CarrierTarget, desk: Desk): boolean =>
  target.side !== undefined && carrierUnder(hit, target, desk) !== target.on;

/** Where `ray` strikes the scene, x and z; none where it strikes nothing, or, for a railing
 * side, something else. */
function struck(ray: Ray, desk: Desk, target: CarrierTarget): Place | undefined {
  const hit = hitOf(ray, desk);

  if (hit === undefined || strays(hit, target, desk)) return undefined;

  return [hit.at[0], hit.at[2]];
}

/** A row held: the pointer that went down, its face, where it began and the orientation it
 * names. */
interface Held extends CarrierTarget {
  readonly id: number;
  readonly start: Place;
  readonly orientation: Orientation | undefined;
}

/** `held`'s row to `end`, in its orientation, else its field's. */
const rowOf = ({ on, side, start, orientation }: Held, end: Place): Operation => ({
  op: "layRow",
  face: on,
  ...(side !== undefined && { side }),
  start,
  end,
  ...(orientation !== undefined && { orientation }),
});

/** The roof face a press at `hit` opens instead of beginning a row: with none selected, the face
 * struck or under the module struck; else another face than `target`, or one under a module on
 * it. None where the press begins a row or selects what it strikes. */
function otherFace(
  target: CarrierTarget | undefined,
  hit: Hit | undefined,
  desk: Desk,
): Id | undefined {
  if (hit === undefined) return undefined;

  if (target === undefined) return faceUnder(desk.reads, hit.id);

  const under = strays(hit, target, desk) ? undefined : carrierUnder(hit, target, desk);

  return under === target.on ? undefined : under;
}

/** A left press: a row begun on the face or railing side selected; with none selected, or on
 * another face, a face struck, or a module on it, selected in its roof view (ADR 31: Lay row works
 * in the roof view); else what it strikes selected. The row held; none where none began. */
function pressed({ id, ray }: Pointed, desk: Desk): Held | undefined {
  const target = targetOf(desk);
  const hit = hitOf(ray, desk);
  const face = otherFace(target, hit, desk);

  if (face !== undefined) {
    desk.face(face);

    return undefined;
  }

  if (target === undefined || hit === undefined || strays(hit, target, desk)) {
    desk.click(ray, false);

    return undefined;
  }

  const start = [hit.at[0], hit.at[2]] as const;

  // Chosen at the press: the row's first module makes the field.
  const row = {
    id,
    ...target,
    start,
    orientation: desk.orientationOn(target.on, target.side),
  };

  return desk.drag.begin(rowOf(row, start)) ? row : undefined;
}

/** The ghost under a mouse or pen moving over the selected face or railing side, or a module on
 * it: where a tap there would lay its module (ADR 31 *The ghost*); none anywhere else, or for a
 * finger. */
function ghostOf({ phase, kind, ray }: Pointed, desk: Desk): Shown {
  const target = phase !== "move" || kind === "touch" ? undefined : targetOf(desk);
  const hit = target && hitOf(ray, desk);

  return target && hit && carrierUnder(hit, target, desk) === target.on
    ? landedOn(hit, target, desk)
    : NOTHING;
}

/** The ghost where a tap at `hit` on `target` would lay its module; none where it reads none. */
function landedOn(hit: Hit, { on, side }: CarrierTarget, desk: Desk): Shown {
  const orientation = desk.orientationOn(on, side);

  const landed = desk.reads.landing({
    face: on,
    ...(side !== undefined && { side }),
    at: [hit.at[0], hit.at[2]],
    ...(orientation !== undefined && { orientation }),
  });

  return "corner" in landed ? { ghost: landed } : NOTHING;
}

/** A move, release or cancel of the pointer holding `held`: the row shown to where it is, or
 * laid, or taken back. The row still held. */
function followed(held: Held, input: Pointed, desk: Desk): Held | undefined {
  if (input.phase === "move") {
    const end = struck(input.ray, desk, held);

    if (end !== undefined) desk.drag.preview(rowOf(held, end));

    return held;
  }

  if (input.phase === "up") desk.drag.commit();
  else desk.drag.cancel();

  return undefined;
}

export function layRow(): ChosenMode {
  /** The row a pointer holds; none outside a drag. */
  let held: Held | undefined;
  /** The pointer down, a row begun or not: no ghost shows until it is let go. */
  let down: number | undefined;
  let shown: Shown = NOTHING;

  /** A press: the ghost goes, and a left one with no row held begins one. */
  const press = (input: Pointed, desk: Desk): void => {
    shown = NOTHING;
    down ??= input.id;

    // A second pointer while a row is held lays nothing of its own.
    if (input.button === 0 && held === undefined) held = pressed(input, desk);
  };

  return {
    pointer: (input, desk) => {
      if (input.phase === "down") {
        press(input, desk);

        return;
      }

      if (held?.id === input.id) held = followed(held, input, desk);
      else if (down === undefined) shown = ghostOf(input, desk);

      if (input.phase !== "move" && down === input.id) down = undefined;
    },
    escape: (desk) => {
      if (held === undefined) return false;

      held = undefined;
      desk.drag.cancel();

      return true;
    },
    forget: () => {
      shown = NOTHING;
    },
    get shown() {
      return shown;
    },
  };
}
