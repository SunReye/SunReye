// Lay row (ADR 31, #957): Module's mode for laying modules on the roof face selected. A press on
// it begins a drag of a row from there, each move shows the row to where the pointer is on the
// roof, and the release lays it as one undo step; a tap lays one module. A refused preview keeps
// the last valid row. Without a face selected a click selects what it strikes, as Select's does.
// Before a press a mouse or pen over the face shows the ghost, read from `landing` (#966).
import type { Hit, Id, Operation, Orientation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import { faceUnder } from "./roof.ts";
import { NOTHING, type ChosenMode, type Desk, type Pointed, type Shown } from "./mode.ts";

type Place = readonly [number, number];

/** The roof face selected, alone; none otherwise. */
function faceOf({ selection, reads }: Desk): Id | undefined {
  const [face, ...more] = selection;

  if (face === undefined || more.length > 0) return undefined;

  const reading = reads.read([face]);

  return "refused" in reading || reading.derived.get(face)?.kind !== "face" ? undefined : face;
}

/** What `ray` strikes first; none where it strikes nothing. */
function hitOf(ray: Ray, { reads }: Desk): Hit | undefined {
  const hit = reads.pick(ray);

  return hit === null || "refused" in hit ? undefined : hit;
}

/** Where `ray` strikes the scene, x and z; none where it strikes nothing. */
function struck(ray: Ray, desk: Desk): Place | undefined {
  const hit = hitOf(ray, desk);

  return hit && [hit.at[0], hit.at[2]];
}

/** A row held: the pointer that went down, its face, where it began and the orientation it
 * names. */
interface Held {
  readonly id: number;
  readonly face: Id;
  readonly start: Place;
  readonly orientation: Orientation | undefined;
}

/** `held`'s row to `end`, in its orientation, else its field's. */
const rowOf = ({ face, start, orientation }: Held, end: Place): Operation => ({
  op: "layRow",
  face,
  start,
  end,
  ...(orientation !== undefined && { orientation }),
});

/** A left press: a row begun on the face selected; on another face, or a module on it, that face
 * selected in its roof view (ADR 31: Lay row works in the roof view); else what it strikes
 * selected. The row held; none where none began. */
function pressed({ id, ray }: Pointed, desk: Desk): Held | undefined {
  const face = faceOf(desk);
  const hit = hitOf(ray, desk);

  if (face === undefined || hit === undefined) {
    desk.click(ray, false);

    return undefined;
  }

  const on = faceUnder(desk.reads, hit.id);

  if (on !== undefined && on !== face) {
    desk.face(on);

    return undefined;
  }

  const start = [hit.at[0], hit.at[2]] as const;

  // Chosen at the press: the row's first module makes the face's field.
  const row = { id, face, start, orientation: desk.orientationOn(face) };

  return desk.drag.begin(rowOf(row, start)) ? row : undefined;
}

/** The ghost under a mouse or pen moving over the selected face, or a module on it: where a tap
 * there would lay its module (ADR 31 *The ghost*); none anywhere else, or for a finger. */
function ghostOf({ phase, kind, ray }: Pointed, desk: Desk): Shown {
  const face = phase !== "move" || kind === "touch" ? undefined : faceOf(desk);

  if (face === undefined) return NOTHING;

  const hit = hitOf(ray, desk);

  if (hit === undefined || faceUnder(desk.reads, hit.id) !== face) return NOTHING;

  const orientation = desk.orientationOn(face);

  const landed = desk.reads.landing({
    face,
    at: [hit.at[0], hit.at[2]],
    ...(orientation !== undefined && { orientation }),
  });

  return "corner" in landed ? { ghost: landed } : NOTHING;
}

/** A move, release or cancel of the pointer holding `held`: the row shown to where it is, or
 * laid, or taken back. The row still held. */
function followed(held: Held, input: Pointed, desk: Desk): Held | undefined {
  if (input.phase === "move") {
    const end = struck(input.ray, desk);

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
