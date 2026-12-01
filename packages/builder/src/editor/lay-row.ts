// Lay row (ADR 31, #957): Module's mode for laying modules on the roof face or railing side
// selected. A press on it begins a drag of a row from there, each move shows the row to where the
// pointer is on it, and the release lays it as one undo step; a tap lays one module. A refused
// preview keeps the last valid row. Without one selected a click selects what it strikes, as
// Select's does. Before a press a mouse or pen over it shows the ghost, read from `landing`
// (#966). A railing side has no roof view: the row hangs on it where the pointer strikes it or
// a module of it, and the engine takes the way along it.
import type { Hit, Id, Operation, Orientation, RailingSide } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import { faceUnder } from "./roof.ts";
import { NOTHING, type ChosenMode, type Desk, type Pointed, type Shown } from "./mode.ts";

type Place = readonly [number, number];

/** What a row is laid on: a roof face, or with `side` the railing side of the balcony `face`. */
interface Target {
  readonly face: Id;
  readonly side?: RailingSide;
}

/** The roof face or railing side selected, alone; none otherwise. */
function targetOf({ selection, reads, railing }: Desk): Target | undefined {
  if (railing !== undefined) return { face: railing.balcony, side: railing.side };

  const [face, ...more] = selection;

  if (face === undefined || more.length > 0) return undefined;

  const reading = reads.read([face]);

  return "refused" in reading || reading.derived.get(face)?.kind !== "face" ? undefined : { face };
}

/** Whether `hit` is on the railing `target`: its balcony, or a module of a field on it. */
function onRailing(hit: Hit, { face, side }: Target, { reads }: Desk): boolean {
  if (hit.kind === "balcony") return hit.id === face;

  if (hit.kind !== "module" || hit.field === undefined) return false;

  const reading = reads.read([hit.field]);
  const field = "refused" in reading ? undefined : reading.derived.get(hit.field);

  return (
    field?.kind === "moduleField" &&
    field.carrier.kind === "balconyRailing" &&
    field.carrier.balcony === face &&
    field.carrier.side === side
  );
}

/** What `ray` strikes first; none where it strikes nothing. */
function hitOf(ray: Ray, { reads }: Desk): Hit | undefined {
  const hit = reads.pick(ray);

  return hit === null || "refused" in hit ? undefined : hit;
}

/** Where `ray` strikes the scene, x and z; none where it strikes nothing, or, for a railing
 * side, something else. */
function struck(ray: Ray, desk: Desk, target: Target): Place | undefined {
  const hit = hitOf(ray, desk);

  if (hit === undefined || (target.side !== undefined && !onRailing(hit, target, desk)))
    return undefined;

  return [hit.at[0], hit.at[2]];
}

/** A row held: the pointer that went down, its face, where it began and the orientation it
 * names. */
interface Held extends Target {
  readonly id: number;
  readonly start: Place;
  readonly orientation: Orientation | undefined;
}

/** `held`'s row to `end`, in its orientation, else its field's. */
const rowOf = ({ face, side, start, orientation }: Held, end: Place): Operation => ({
  op: "layRow",
  face,
  ...(side !== undefined && { side }),
  start,
  end,
  ...(orientation !== undefined && { orientation }),
});

/** A left press: a row begun on the face or railing side selected; on another face, or a module
 * on it, that face selected in its roof view (ADR 31: Lay row works in the roof view); else
 * what it strikes selected. The row held; none where none began. */
function pressed({ id, ray }: Pointed, desk: Desk): Held | undefined {
  const target = targetOf(desk);
  const hit = hitOf(ray, desk);

  if (target === undefined || hit === undefined) {
    desk.click(ray, false);

    return undefined;
  }

  if (target.side !== undefined && !onRailing(hit, target, desk)) {
    desk.click(ray, false);

    return undefined;
  }

  const on = target.side === undefined ? faceUnder(desk.reads, hit.id) : undefined;

  if (on !== undefined && on !== target.face) {
    desk.face(on);

    return undefined;
  }

  const start = [hit.at[0], hit.at[2]] as const;

  // Chosen at the press: the row's first module makes the field.
  const row = {
    id,
    ...target,
    start,
    orientation: desk.orientationOn(target.face, target.side),
  };

  return desk.drag.begin(rowOf(row, start)) ? row : undefined;
}

/** The ghost under a mouse or pen moving over the selected face or railing side, or a module on
 * it: where a tap there would lay its module (ADR 31 *The ghost*); none anywhere else, or for a
 * finger. */
function ghostOf({ phase, kind, ray }: Pointed, desk: Desk): Shown {
  const target = phase !== "move" || kind === "touch" ? undefined : targetOf(desk);
  const hit = target && hitOf(ray, desk);

  return target && hit && lies(hit, target, desk) ? landedOn(hit, target, desk) : NOTHING;
}

/** Whether `hit` is on `target`, a roof face or a railing side. */
const lies = (hit: Hit, target: Target, desk: Desk): boolean =>
  target.side === undefined
    ? faceUnder(desk.reads, hit.id) === target.face
    : onRailing(hit, target, desk);

/** The ghost where a tap at `hit` on `target` would lay its module; none where it reads none. */
function landedOn(hit: Hit, { face, side }: Target, desk: Desk): Shown {
  const orientation = desk.orientationOn(face, side);

  const landed = desk.reads.landing({
    face,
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
